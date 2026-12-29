import type { DotsData } from "../model";

/** The route of the newest Bot chat that can be opened, else of the Bots screen. */
export function latestBotChatRoute(data: Pick<DotsData, "dots" | "chats">): string {
  const bots = new Set(data.dots.map((dot) => dot.id));
  let latest: DotsData["chats"][number] | null = null;
  for (const chat of data.chats) {
    if (!bots.has(chat.dotId) || !chat.agentId || !chat.serverId || chat.archivedAt) continue;
    if (!latest || chat.createdAt >= latest.createdAt) latest = chat;
  }
  if (!latest) return "/dots";
  return `/dots?specialist=${encodeURIComponent(latest.dotId)}&conversation=${encodeURIComponent(latest.draftId)}`;
}
