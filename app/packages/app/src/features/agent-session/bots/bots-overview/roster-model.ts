import type { DotChat } from "../model";

/** The newest chat of each Bot (moved here from the retired sidebar grid; the hub model needs it). */
export function latestChatsByDot(chats: readonly DotChat[]): ReadonlyMap<string, DotChat> {
  const latest = new Map<string, DotChat>();
  for (const chat of chats) {
    const current = latest.get(chat.dotId);
    if (!current || chat.createdAt > current.createdAt) latest.set(chat.dotId, chat);
  }
  return latest;
}

export interface BotRowSummary {
  draft: string | null;
  chat: DotChat | null;
}

export function botRowSummary(
  dotId: string,
  tasks: Readonly<Record<string, string>>,
  latestChats: ReadonlyMap<string, DotChat>,
): BotRowSummary {
  return {
    draft: tasks[dotId]?.trim() || null,
    chat: latestChats.get(dotId) ?? null,
  };
}

/**
 * Keyboard movement through the roster in reading order. Left or Up goes back, Right or Down goes
 * forward, Home and End jump. Returns the new index, or null when the key is not a movement key.
 * It stops at the ends rather than wrapping, so End is always reachable and never surprising.
 */
export function moveRosterFocus(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case "ArrowLeft":
    case "ArrowUp":
      return Math.max(0, index - 1);
    case "ArrowRight":
    case "ArrowDown":
      return Math.min(count - 1, index + 1);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
