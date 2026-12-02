import type { ChatHistoryTabTarget } from "./model";

/**
 * One tab per attachment pill: the snapshot location names it; the source is what it shows.
 * Kept outside the chat-history feature so the panel manifest can key tabs without
 * importing the feature entry (which registers panels and would close an import cycle).
 */
export function chatHistorySnapshotIdentity(target: ChatHistoryTabTarget): string {
  const { snapshot } = target;
  return snapshot.kind === "message"
    ? `message_${snapshot.agentId.length}_${snapshot.agentId}_${snapshot.messageId}`
    : `draft_${snapshot.attachmentId}`;
}
