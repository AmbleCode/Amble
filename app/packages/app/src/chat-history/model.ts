import type { AgentAttachment } from "@getpaseo/protocol/messages";
import type { ChatHistoryContextAttachment } from "@/attachments/types";
import type { StreamItem } from "@/types/stream";
import type { ChatHistoryTabTarget } from "@/workspace-tabs/model";

type TextAttachment = Extract<AgentAttachment, { type: "text" }>;

/** A sent pill asks its stream owner to open the history behind it. */
export interface ChatHistoryOpenRequest {
  messageKey: string;
  attachment: TextAttachment;
}

export function isChatHistoryAttachment(attachment: AgentAttachment): attachment is TextAttachment {
  return attachment.type === "text" && attachment.contextKind === "chat_history";
}

function sourceReference(
  source: TextAttachment["chatHistorySource"] | ChatHistoryContextAttachment["source"],
): ChatHistoryTabTarget["source"] {
  const agentId = source?.agentId.trim();
  if (!agentId) return undefined;
  return { agentId, boundaryCursor: source?.boundaryCursor ?? null };
}

function withSource(
  snapshot: ChatHistoryTabTarget["snapshot"],
  source: ChatHistoryTabTarget["source"],
): ChatHistoryTabTarget {
  return source ? { kind: "chat_history", snapshot, source } : { kind: "chat_history", snapshot };
}

/** Target for a sent message's pill; messages sent before the source reference existed omit it. */
export function buildSentChatHistoryTabTarget(input: {
  agentId: string;
  messageId: string;
  attachment: TextAttachment;
}): ChatHistoryTabTarget {
  return withSource(
    { kind: "message", agentId: input.agentId, messageId: input.messageId },
    sourceReference(input.attachment.chatHistorySource),
  );
}

export function buildDraftChatHistoryTabTarget(
  attachment: ChatHistoryContextAttachment,
): ChatHistoryTabTarget {
  return withSource(
    { kind: "draft", attachmentId: attachment.id },
    sourceReference(attachment.source),
  );
}

/** The identity a sent pill records for its message, matching the stream item it renders from. */
export function chatHistoryMessageKey(item: {
  id: string;
  clientMessageId?: string;
  messageId?: string;
}): string {
  return item.clientMessageId ?? item.messageId ?? item.id;
}

export function findSentChatHistorySnapshot(
  items: readonly StreamItem[],
  messageKey: string,
): TextAttachment | null {
  for (const item of items) {
    if (item.kind !== "user_message") continue;
    if (
      item.id !== messageKey &&
      item.clientMessageId !== messageKey &&
      item.messageId !== messageKey
    )
      continue;
    const attachment = item.attachments?.find(isChatHistoryAttachment);
    if (attachment) return attachment;
  }
  return null;
}

/** The saved text without the wrapper the host adds for the model. */
export function chatHistorySnapshotText(attachment: TextAttachment): string {
  return attachment.text
    .replace(/^\s*<chat-history-summary>\s*/u, "")
    .replace(/\s*<\/chat-history-summary>\s*$/u, "");
}

interface TimelineEntrySpan {
  seqStart: number;
  seqEnd: number;
}

/**
 * Keeps the entries the fork included. Returns null when an entry spans the boundary, because
 * showing it would include content written after the fork.
 */
export function selectEntriesAtForkBoundary<T extends TimelineEntrySpan>(
  entries: readonly T[],
  boundarySeq: number,
): T[] | null {
  const kept: T[] = [];
  for (const entry of entries) {
    if (entry.seqStart > boundarySeq) continue;
    if (entry.seqEnd > boundarySeq) return null;
    kept.push(entry);
  }
  return kept;
}
