import { useMemo } from "react";
import { useShallow } from "zustand/shallow";
import { selectAgentTurnPresentation, useSessionStore } from "@/stores/session-store";
import type { DotsData, BotsProject } from "../model";
import { projectCoordinatorId } from "../project-board/model";

/** The newest saved chat per bot that already has a host agent; saved links alone prove nothing. */
export function latestAgentChats(data: DotsData, dotIds: readonly string[]) {
  const wanted = new Set(dotIds);
  const latest = new Map<string, { serverId: string; agentId: string; createdAt: number }>();
  for (const chat of data.chats) {
    if (!wanted.has(chat.dotId) || !chat.serverId || !chat.agentId) continue;
    const current = latest.get(chat.dotId);
    if (!current || chat.createdAt > current.createdAt)
      latest.set(chat.dotId, {
        serverId: chat.serverId,
        agentId: chat.agentId,
        createdAt: chat.createdAt,
      });
  }
  return latest;
}

/**
 * Ids of the project's bots, Coordinator included, whose latest conversation is running now.
 * Read from the live session, so a bot with only a saved link or an unsent draft is not counted.
 */
export function useWorkingBotIds(data: DotsData, project: BotsProject): ReadonlySet<string> {
  const dotIds = useMemo(
    () => [projectCoordinatorId(project.id), ...project.dotIds],
    [project.id, project.dotIds],
  );
  const targets = useMemo(() => [...latestAgentChats(data, dotIds)], [data, dotIds]);
  const working = useSessionStore(
    useShallow((state) =>
      targets
        .filter(([, target]) => {
          const session = state.sessions[target.serverId];
          return !!session && selectAgentTurnPresentation(session, target.agentId).isActive;
        })
        .map(([dotId]) => dotId),
    ),
  );
  return useMemo(() => new Set(working), [working]);
}
