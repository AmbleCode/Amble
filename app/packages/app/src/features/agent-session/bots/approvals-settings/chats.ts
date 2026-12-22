import type { DotsData } from "../model";
import type { ApprovalsChat } from "./model";

/** Saved conversations read per Bot, newest first: enough to reach its conversation answers. */
const PER_BOT = 20;

export function approvalsChats(data: DotsData, serverId: string): ApprovalsChat[] {
  return data.dots.flatMap((dot) =>
    data.chats
      .filter((chat) => chat.dotId === dot.id && chat.serverId === serverId)
      .toReversed()
      .slice(0, PER_BOT)
      .flatMap((chat) =>
        chat.agentId && chat.workspaceId
          ? [
              {
                botId: dot.id,
                target: { agentId: chat.agentId, workspaceId: chat.workspaceId, dotId: dot.id },
                computer: dot.computerBinding?.serverId === serverId,
              },
            ]
          : [],
      ),
  );
}
