import { describeConnectionFailure } from "@/utils/connection-failure";
import { boundClientErrorText } from "./store";
import type { ClientErrorEntry } from "./types";

export const CLIENT_ERROR_SECTION_TITLE = "Client errors";
export const CLIENT_ERROR_SECTION_MAX_ENTRIES = 10;
export const CLIENT_ERROR_PROMPT_MAX_ENTRIES = 10;
export const CLIENT_ERROR_PROMPT_MAX_CHARS = 12_000;
export const CLIENT_ERROR_DIAGNOSTIC_MAX_CHARS = 8_000;

export interface ClientErrorPromptContext {
  platform: string;
  appVersion?: string | null;
  hostLabel?: string | null;
  workspaceId?: string | null;
  diagnosticReport?: string | null;
}

export function formatClientErrorEntry(entry: ClientErrorEntry): string {
  const details = [
    `at=${entry.at}`,
    `source=${entry.source}`,
    entry.code ? `code=${entry.code}` : null,
    entry.hostServerId ? `host=${entry.hostServerId}` : null,
  ]
    .filter(Boolean)
    .join(" ");
  const lines = [`- ${details}`, indentClientErrorBlock(entry.message)];
  if (entry.stack) lines.push(indentClientErrorBlock(entry.stack));
  return lines.join("\n");
}

function indentClientErrorBlock(text: string): string {
  return text
    .split("\n")
    .map((line) => `  ${line}`)
    .join("\n");
}

export function formatClientErrorSection(entries: ClientErrorEntry[]): string {
  const header = `${CLIENT_ERROR_SECTION_TITLE} (${entries.length} collected)`;
  if (entries.length === 0) return `${header}\n  none collected`;
  const newestFirst = [...entries].toReversed();
  const shown = newestFirst.slice(0, CLIENT_ERROR_SECTION_MAX_ENTRIES);
  const lines = [header, ...shown.map(formatClientErrorEntry)];
  const omitted = newestFirst.length - shown.length;
  if (omitted > 0) lines.push(`[${omitted} earlier errors omitted]`);
  return lines.join("\n");
}

/**
 * Builds the capture entry for a host connection failure. Only the bounded failure
 * code and its plain-language sentence are used; raw transport text is not retained.
 */
export function buildConnectionErrorEntry(input: {
  serverId: string;
  lastError: string | null;
  at?: string;
}): ClientErrorEntry | null {
  const failure = describeConnectionFailure(input.lastError);
  if (!failure) return null;
  return {
    id: 0,
    at: input.at ?? new Date().toISOString(),
    source: "connection",
    code: failure.code,
    message: failure.message,
    stack: null,
    hostServerId: input.serverId,
  };
}

export function buildClientErrorAgentPrompt(input: {
  errors: ClientErrorEntry[];
  context: ClientErrorPromptContext;
}): string {
  const { context } = input;
  const newestFirst = [...input.errors].toReversed();
  const shown = newestFirst.slice(0, CLIENT_ERROR_PROMPT_MAX_ENTRIES);
  const lines = [
    "An Amble client error was reported from my device. Diagnose it and fix it when the relevant source is in this workspace.",
    "",
    "Client context:",
    `- Platform: ${context.platform}`,
    `- App version: ${context.appVersion ?? "unknown"}`,
  ];
  if (context.hostLabel) lines.push(`- Host: ${context.hostLabel}`);
  if (context.workspaceId) lines.push(`- Workspace: ${context.workspaceId}`);
  lines.push("", `Recent client errors (${shown.length} of ${input.errors.length}, newest first):`);
  if (shown.length === 0) {
    lines.push("- none collected");
  } else {
    lines.push(...shown.map(formatClientErrorEntry));
    const omitted = newestFirst.length - shown.length;
    if (omitted > 0) lines.push(`[${omitted} earlier errors omitted]`);
  }
  if (context.diagnosticReport) {
    lines.push(
      "",
      "Client diagnostics report (secrets removed):",
      "```text",
      boundClientErrorText(context.diagnosticReport, CLIENT_ERROR_DIAGNOSTIC_MAX_CHARS),
      "```",
    );
  }
  lines.push(
    "",
    "Inspect the client source, logs and the errors above. Identify the root cause, make the smallest safe edits inside the approved workspace, and re-run the relevant checks. If the source that produced the error is not in this workspace, report the likely cause and the next concrete step instead. Do not claim success without verification.",
  );
  return boundClientErrorText(lines.join("\n"), CLIENT_ERROR_PROMPT_MAX_CHARS);
}
