import type { DotsData } from "../model";
import type { ApprovalsChat } from "./model";

/** Saved conversations read per Bot, newest first: enough to reach its conversation answers. */
const PER_BOT = 20;

function chatTargets(
  dot: DotsData["dots"][number],
  agentId: string,
  workspaceId: string,
  serverId: string,
): ApprovalsChat {
  const target = { agentId, workspaceId, dotId: dot.id };
  const computer = dot.computerBinding?.serverId === serverId ? { serverId, ...target } : null;
  return { botId: dot.id, target, computer };
}

export function approvalsChats(data: DotsData, serverId: string): ApprovalsChat[] {
  return data.dots.flatMap((dot) =>
    data.chats
      .filter((chat) => chat.dotId === dot.id && chat.serverId === serverId)
      .toReversed()
      .slice(0, PER_BOT)
      .flatMap((chat) =>
        chat.agentId && chat.workspaceId
          ? [chatTargets(dot, chat.agentId, chat.workspaceId, serverId)]
          : [],
      ),
  );
}
