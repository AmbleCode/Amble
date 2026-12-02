import { createHmac, randomBytes } from "node:crypto";
import type { ProgressObservation, RunEvidenceSource } from "./contracts.js";

/** Structural projection of the existing provider timeline, not a second tool executor. */
export interface ProgressToolResult {
  name: string;
  status: "running" | "completed" | "failed" | "canceled";
  error: unknown;
  detail: { type: string; [key: string]: unknown };
}
const pollingTools = new Set(["write_stdin", "wait", "sleep", "poll", "wait_agent"]);
const labels: Record<string, string> = {
  shell: "Shell command",
  read: "Read file",
  search: "Search",
  fetch: "Fetch document",
  edit: "Edit file",
  write: "Write file",
  worktree_setup: "Prepare worktree",
  sub_agent: "Delegate task",
};
function isCommandFailure(detail: ProgressToolResult["detail"]) {
  return (
    detail.type === "shell" &&
    typeof detail.exitCode === "number" &&
    Number.isFinite(detail.exitCode) &&
    detail.exitCode !== 0
  );
}
function toolOutcome(row: ProgressToolResult): "failed" | "unknown" | "succeeded" {
  if (row.status === "failed" || isCommandFailure(row.detail)) return "failed";
  if (row.detail.type === "shell" && row.detail.exitCode !== 0) return "unknown";
  return "succeeded";
}
function toolActivity(type: string): "read" | "write" | "other" {
  if (["read", "search", "fetch"].includes(type)) return "read";
  if (["edit", "write"].includes(type)) return "write";
  return "other";
}
function toolFailureCode(row: ProgressToolResult) {
  if (isCommandFailure(row.detail)) return "COMMAND_EXIT_NONZERO";
  if (row.status === "failed") return "PROVIDER_TOOL_FAILED";
  return null;
}
/** Opaque keys are session-local and never permit recovering commands or credentials. */
export function createProgressToolAdapter() {
  const secret = randomBytes(32);
  const fingerprint = (value: unknown): string | null => {
    try {
      let nodes = 0,
        characters = 0;
      const serialized = JSON.stringify(value, (_key, item: unknown) => {
        nodes++;
        if (typeof item === "string") characters += item.length;
        if (nodes > 512 || characters > 65536) throw new Error("PROGRESS_OBSERVATION_LIMIT");
        return item;
      });
      if (!serialized || Buffer.byteLength(serialized) > 65536) return null;
      return createHmac("sha256", secret).update(serialized).digest("hex");
    } catch {
      return null;
    }
  };
  return (
    row: ProgressToolResult,
    identity: { eventId: string; at: string; source: RunEvidenceSource },
  ): ProgressObservation[] => {
    if (
      row.status === "running" ||
      row.status === "canceled" ||
      pollingTools.has(row.name.split(".").at(-1) ?? row.name)
    )
      return [];
    const detail = row.detail;
    const outcome = toolOutcome(row);
    const activity = toolActivity(detail.type);
    // Sort selected inputs; output changes do not create a different operation identity.
    const inputs = Object.fromEntries(
      Object.keys(detail)
        .sort()
        .filter(
          (key) =>
            [
              "type",
              "command",
              "cwd",
              "filePath",
              "offset",
              "limit",
              "query",
              "toolName",
              "url",
              "prompt",
              "oldString",
              "newString",
            ].includes(key) ||
            (key === "content" && detail.type === "write"),
        )
        .map((key) => [key, detail[key]]),
    );
    // Unknown tool forms cannot qualify repeated operations from a name alone.
    if (!labels[detail.type] || Object.keys(inputs).length < 2) return [];
    const operationKey = fingerprint({ name: row.name, inputs });
    if (!operationKey) return [];
    const output = Object.fromEntries(
      Object.keys(detail)
        .sort()
        .filter((key) =>
          [
            "output",
            "content",
            "result",
            "exitCode",
            "code",
            "codeText",
            "numFiles",
            "numMatches",
            "filePaths",
            "webResults",
          ].includes(key),
        )
        .map((key) => [key, detail[key]]),
    );
    const knownOutput = Object.values(output).some(
      (value) => value !== undefined && value !== null,
    );
    const error =
      row.error instanceof Error ? { name: row.error.name, message: row.error.message } : row.error;
    const resultKey = knownOutput || error != null ? fingerprint({ output, error }) : null;
    const event: ProgressObservation = {
      ...identity,
      source: { ...identity.source },
      kind: "operation",
      operationKey,
      operation: labels[detail.type]!,
      activity,
      outcome,
      failureCode: toolFailureCode(row),
      resultKey,
      evidenceKey: outcome === "succeeded" && activity === "read" ? resultKey : null,
    };
    const observations: ProgressObservation[] = [];
    if (event.evidenceKey)
      observations.push({
        ...identity,
        source: { ...identity.source },
        eventId: `${identity.eventId}:evidence`,
        kind: "evidence",
        evidenceKey: event.evidenceKey,
      });
    observations.push(event);
    return observations;
  };
}
