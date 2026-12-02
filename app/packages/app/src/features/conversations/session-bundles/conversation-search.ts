import type { BundleConversation } from "./read";

/** Title or agent id, case-insensitive. An empty query keeps every conversation. */
export function filterConversations(
  conversations: BundleConversation[],
  query: string,
): BundleConversation[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return conversations;
  return conversations.filter(
    (conversation) =>
      conversation.title.toLowerCase().includes(needle) ||
      conversation.id.toLowerCase().includes(needle),
  );
}
