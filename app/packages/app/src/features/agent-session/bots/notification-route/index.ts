import { dotsRepository } from "../device-store";
import type { DotsData } from "../model";

/**
 * The Bots tab route (Bot workspace) for an agent that belongs to a saved Bot conversation, or
 * null when the agent is an ordinary workspace agent. Matches on host and agent only: a
 * notification carries both, and the saved chat link is the proof the agent is a Bot's.
 */
export function botConversationRouteFor(
  data: DotsData,
  target: { serverId: string; agentId: string },
): string | null {
  const chat = data.chats.find(
    (row) =>
      row.serverId === target.serverId &&
      row.agentId === target.agentId &&
      Boolean(row.workspaceId) &&
      data.dots.some((dot) => dot.id === row.dotId),
  );
  if (!chat) return null;
  return `/dots?specialist=${encodeURIComponent(chat.dotId)}&panel=computer&conversation=${encodeURIComponent(chat.draftId)}`;
}

/** Loads the saved Bots data if needed. Any failure answers null so the tap opens the agent. */
export async function resolveBotNotificationRoute(target: {
  serverId: string;
  agentId: string;
}): Promise<string | null> {
  try {
    await dotsRepository.load();
    return botConversationRouteFor(dotsRepository.getSnapshot().data, target);
  } catch {
    return null;
  }
}
