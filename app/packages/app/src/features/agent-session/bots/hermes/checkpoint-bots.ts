import type { DotsData } from "../model";
import type { CheckpointBotChoice } from "./checkpoints-panel";

/**
 * Each Bot's newest chat on `serverId`, as the Bot checkpoints are taken for: its agent and its
 * name. A Bot with no chat on that computer has nothing to take a checkpoint of.
 */
export function checkpointBotsOf(
  data: Pick<DotsData, "chats" | "dots">,
  serverId: string | null,
): CheckpointBotChoice[] {
  if (!serverId) return [];
  const latest = new Map<string, { agentId: string; name: string; createdAt: number }>();
  for (const chat of data.chats) {
    if (!chat.agentId || chat.serverId !== serverId) continue;
    const current = latest.get(chat.dotId);
    if (current && current.createdAt >= chat.createdAt) continue;
    latest.set(chat.dotId, {
      agentId: chat.agentId,
      name: data.dots.find((dot) => dot.id === chat.dotId)?.name ?? chat.title,
      createdAt: chat.createdAt,
    });
  }
  return [...latest.values()].map(({ agentId, name }) => ({ agentId, name }));
}
