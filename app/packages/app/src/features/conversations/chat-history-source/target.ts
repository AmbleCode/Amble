import { z } from "zod";
import type { ChatHistoryTabTarget } from "@/workspace-tabs/model";
import { chatHistorySnapshotIdentity } from "@/workspace-tabs/chat-history-identity";

// Pure identity, normalization and storage rules for the chat history tab. The
// workspace-tabs/identity.ts and stores/workspace-layout-storage.ts call into this file; keep it
// free of React and of imports from those two files so there is no cycle.

/** One tab per attachment pill: the snapshot location names it; the source is what it shows. */
export { chatHistorySnapshotIdentity };

function trimNonEmpty(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function normalizeChatHistoryTabTarget(
  value: ChatHistoryTabTarget,
): ChatHistoryTabTarget | null {
  const snapshot = isPlainRecord(value.snapshot) ? value.snapshot : null;
  let normalizedSnapshot: ChatHistoryTabTarget["snapshot"] | null = null;
  if (snapshot?.kind === "message") {
    const agentId = trimNonEmpty(snapshot.agentId);
    const messageId = trimNonEmpty(snapshot.messageId);
    normalizedSnapshot = agentId && messageId ? { kind: "message", agentId, messageId } : null;
  } else if (snapshot?.kind === "draft") {
    const attachmentId = trimNonEmpty(snapshot.attachmentId);
    normalizedSnapshot = attachmentId ? { kind: "draft", attachmentId } : null;
  }
  if (!normalizedSnapshot) return null;
  const sourceAgentId = isPlainRecord(value.source) ? trimNonEmpty(value.source.agentId) : null;
  if (!sourceAgentId || !value.source) {
    return { kind: "chat_history", snapshot: normalizedSnapshot };
  }
  const cursor = value.source.boundaryCursor;
  const boundaryCursor =
    cursor && trimNonEmpty(cursor.epoch) && Number.isInteger(cursor.seq) && cursor.seq >= 0
      ? { epoch: cursor.epoch, seq: cursor.seq }
      : null;
  return {
    kind: "chat_history",
    snapshot: normalizedSnapshot,
    source: { agentId: sourceAgentId, boundaryCursor },
  };
}

export const chatHistoryTabTargetStorageSchema = z.strictObject({
  kind: z.literal("chat_history"),
  snapshot: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("message"), agentId: z.string(), messageId: z.string() }),
    z.strictObject({ kind: z.literal("draft"), attachmentId: z.string() }),
  ]),
  source: z
    .strictObject({
      agentId: z.string(),
      boundaryCursor: z
        .strictObject({ epoch: z.string(), seq: z.number().int().nonnegative() })
        .nullable(),
    })
    .optional(),
});
