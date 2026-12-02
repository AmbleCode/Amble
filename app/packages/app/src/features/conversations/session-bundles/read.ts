import { SESSION_REFERENCE_FORMAT_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  redactSessionPayload,
  redactBundle,
  SESSION_BUNDLE_MAX_TEXT_LENGTH,
  SESSION_BUNDLE_MAX_BYTES,
  utf8Bytes,
  serializeSessionBundle,
  SessionBundleError,
  type SessionBundle,
} from "./format";

export type SessionBundleClient = Pick<
  DaemonClient,
  "fetchAgents" | "fetchAgentTimeline" | "getCheckoutDiff"
> &
  Partial<
    Pick<
      DaemonClient,
      | "buildAgentForkContext"
      | "createAgent"
      | "waitForFinish"
      | "cancelAgent"
      | "archiveAgent"
      | "getLastServerInfoMessage"
    >
  >;
export interface BundleConversation {
  id: string;
  title: string;
}

export async function listBundleConversations(
  client: SessionBundleClient,
  workspaceId: string,
  cursor?: string,
): Promise<{ conversations: BundleConversation[]; nextCursor: string | null }> {
  try {
    const response = await client.fetchAgents({
      page: { limit: 100, ...(cursor ? { cursor } : {}) },
    });
    const conversations = response.entries
      .filter(({ agent }) => agent.workspaceId === workspaceId)
      .map(({ agent }) => ({
        id: agent.id,
        title: redactSessionPayload(agent.title ?? "Untitled conversation").value,
      }));
    const nextCursor = response.pageInfo?.hasMore ? response.pageInfo.nextCursor : null;
    if (nextCursor && nextCursor === cursor)
      throw new SessionBundleError("SESSION_BUNDLE_READ_FAILED");
    return { conversations, nextCursor };
  } catch {
    throw new SessionBundleError("SESSION_BUNDLE_READ_FAILED");
  }
}

function redactVisibleBundle(bundle: SessionBundle): SessionBundle {
  // Browser sharing fails closed on the complete input before scanning/filtering.
  if (
    utf8Bytes(JSON.stringify(bundle)) > SESSION_BUNDLE_MAX_BYTES ||
    bundle.transcript.some((entry) => entry.text.length > SESSION_BUNDLE_MAX_TEXT_LENGTH)
  )
    throw new SessionBundleError("SESSION_BUNDLE_TOO_LARGE");
  const redacted = redactBundle(bundle);
  const count = redacted.transcript.length;
  // A split private key may consume metadata. Restore only fixed host discriminators.
  redacted.transcript = redacted.transcript
    .map((entry, index) => ({ ...entry, kind: bundle.transcript[index].kind }))
    .filter((entry) => entry.kind === "user_message" || entry.kind === "assistant_message");
  redacted.verification = [];
  redacted.workingTreeDiff = null;
  redacted.selection.partial ||= count !== redacted.transcript.length;
  redacted.selection.description =
    "Selected visible messages from the latest 100 host timeline entries. Tool events, reasoning, command results, files and images are excluded.";
  return redacted;
}

export async function readSessionBundle(
  client: SessionBundleClient,
  workspaceId: string,
  agentId: string,
  includeDiff: boolean,
  visibleOnly = false,
): Promise<SessionBundle> {
  try {
    const timeline = await client.fetchAgentTimeline(agentId, {
      direction: "tail",
      limit: 100,
      projection: "canonical",
    });
    const agent = timeline.agent;
    if (
      !agent ||
      agent.workspaceId !== workspaceId ||
      timeline.error ||
      timeline.staleCursor ||
      timeline.gap
    )
      throw new SessionBundleError("SESSION_BUNDLE_READ_FAILED");
    let diff: string | null = null;
    if (includeDiff) {
      const result = await client.getCheckoutDiff(agent.cwd, { mode: "uncommitted" });
      if (
        result.error ||
        result.diffTooLarge ||
        result.files.some((file) => file.status === "too_large")
      )
        throw new SessionBundleError("SESSION_BUNDLE_READ_FAILED");
      // The host's structured diff preserves binary/rename metadata and exact hunk text.
      diff = JSON.stringify(result.files, null, 2);
    }
    const verification: string[] = [];
    const transcript = timeline.entries.map(({ item, timestamp }, transcriptIndex) => {
      if (item.type === "tool_call" && item.detail.type === "shell" && item.status !== "running") {
        verification.push(
          JSON.stringify({
            source: "observed-provider-command-result",
            transcriptIndex,
            timestamp,
            status: item.status,
            command: item.detail.command,
            exitCode: item.detail.exitCode ?? null,
            output: item.detail.output ?? "",
          }),
        );
      }
      return {
        kind: item.type,
        timestamp,
        text: "text" in item && typeof item.text === "string" ? item.text : JSON.stringify(item),
      };
    });
    const bundle: SessionBundle = {
      format: SESSION_REFERENCE_FORMAT_EMIT,
      version: 1,
      purpose: "human-review-only",
      exportedAt: new Date().toISOString(),
      title: agent.title ?? "Untitled conversation",
      provider: agent.provider,
      model: agent.model,
      transcript,
      selection: {
        partial: timeline.hasOlder || timeline.hasNewer,
        description: "Latest 100 host timeline entries; embedded images are omitted.",
      },
      workingTreeDiff: diff,
      verification,
      redactions: 0,
    };
    if (visibleOnly)
      return JSON.parse(serializeSessionBundle(redactVisibleBundle(bundle))) as SessionBundle;
    // Scan the complete source before omitting anything: a private key can span entries.
    const redacted = redactBundle(bundle);
    const omitted = new Set<number>();
    redacted.transcript = redacted.transcript.map((entry, index) => {
      if (entry.text.length <= SESSION_BUNDLE_MAX_TEXT_LENGTH) return entry;
      omitted.add(index);
      return {
        ...entry,
        text: "Entry omitted: exceeds the 64,000-character handoff limit. Its content is not included.",
      };
    });
    const evidenceCount = redacted.verification.length;
    redacted.verification = redacted.verification.filter((evidence) => {
      if (evidence.length > SESSION_BUNDLE_MAX_TEXT_LENGTH) return false;
      try {
        return !omitted.has(JSON.parse(evidence).transcriptIndex);
      } catch {
        return false;
      }
    });
    const omittedEvidence = evidenceCount - redacted.verification.length;
    if (omitted.size || omittedEvidence) {
      redacted.selection.partial = true;
      redacted.selection.description = `${omitted.size} ${omitted.size === 1 ? "entry" : "entries"} omitted because of the per-entry size limit; ${omittedEvidence} command ${omittedEvidence === 1 ? "result" : "results"} left out. Omitted entries are labeled in the transcript.`;
    }
    return JSON.parse(serializeSessionBundle(redacted)) as SessionBundle;
  } catch (error) {
    if (error instanceof SessionBundleError) throw error;
    throw new SessionBundleError("SESSION_BUNDLE_READ_FAILED");
  }
}
