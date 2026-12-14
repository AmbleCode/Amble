import type { DotChat } from "../model";
import type { HubItem } from "./hub-model";

export interface WaitingChat {
  serverId: string;
  agentId: string;
  /** Names a conversation the row does not already show; `null` for the one it does. */
  chatTitle: string | null;
}

/**
 * The saved conversations of a Bot that reported it is waiting for an approval or an answer, with
 * the conversation its row shows first. A conversation with nothing pending draws nothing, so
 * listing every open one claims no work.
 */
export function waitingChats(item: HubItem, chats: readonly DotChat[]): WaitingChat[] {
  if (item.reason !== "approval") return [];
  const waiting: WaitingChat[] = [];
  const seen = new Set<string>();
  for (const chat of chats) {
    const { serverId, agentId } = chat;
    if (chat.dotId !== item.dot.id || chat.archivedAt || !serverId || !agentId) continue;
    const key = `${serverId}\u0000${agentId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (item.chat?.serverId === serverId && item.chat.agentId === agentId) {
      waiting.unshift({ serverId, agentId, chatTitle: null });
    } else {
      waiting.push({ serverId, agentId, chatTitle: chat.title.trim() });
    }
  }
  return waiting;
}
