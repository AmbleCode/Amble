import { useSyncExternalStore } from "react";
import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";
import { useSessionStore } from "@/stores/session-store";
import { dotsRepository } from "./device-store";

/**
 * Which Bot owns a host workspace. New Bot workspaces carry their Bot id in workspace metadata;
 * older ones are recognised from a Bot agent's discovery label, then from the device's saved Bot
 * chats and computer bindings. No match means it is an ordinary workspace.
 */
export function useWorkspaceBotId(input: {
  serverId: string;
  workspaceId: string;
  metadataBotId?: string | null;
}): string | null {
  const { serverId, workspaceId } = input;
  const known = input.metadataBotId ?? null;
  const agentBotId = useSessionStore((state) => {
    if (known) return null;
    const session = state.sessions[serverId];
    if (!session) return null;
    for (const agent of session.agents.values()) {
      if (agent.workspaceId !== workspaceId) continue;
      const dotId = readSongAgentDescriptor(agent.labels)?.dotId;
      if (dotId) return dotId;
    }
    return null;
  });
  const savedBotId = useSyncExternalStore(
    dotsRepository.subscribe,
    () => {
      if (known || agentBotId) return null;
      const data = dotsRepository.getSnapshot().data;
      for (let index = data.chats.length - 1; index >= 0; index -= 1) {
        const chat = data.chats[index];
        if (chat?.serverId === serverId && chat.workspaceId === workspaceId) return chat.dotId;
      }
      const bound = data.dots.find(
        (dot) =>
          dot.computerBinding?.serverId === serverId &&
          dot.computerBinding.workspaceId === workspaceId,
      );
      return bound?.id ?? null;
    },
    () => null,
  );
  return known ?? agentBotId ?? savedBotId;
}

/** The saved mascot character for a Bot, readable outside the Bots screen's provider. */
export function useBotMascotChoice(botId: string | null): string | undefined {
  return useSyncExternalStore(
    dotsRepository.subscribe,
    () => {
      if (!botId) return undefined;
      return dotsRepository.getSnapshot().data.dots.find((dot) => dot.id === botId)?.mascot;
    },
    () => undefined,
  );
}
