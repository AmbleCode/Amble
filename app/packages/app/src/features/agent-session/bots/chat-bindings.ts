import { settleComputerMoves } from "./computer-move/model";
import type { DotsData } from "./model";

export interface CompletedDotCreation {
  draftId: string;
  lifecycle: string;
  serverId: string;
  workspaceId?: string;
  agentId: string | null;
}
/** Only exact draft receipts can bind conversations; titles and recent selections cannot. */
export function bindDotChats(data: DotsData, creations: readonly CompletedDotCreation[]): DotsData {
  let changed = false;
  const chats = data.chats.map((chat) => {
    if (chat.agentId) return chat;
    const match = creations.find(
      (entry) =>
        entry.draftId === chat.draftId &&
        entry.lifecycle === "sent" &&
        entry.agentId &&
        entry.workspaceId,
    );
    if (!match) return chat;
    changed = true;
    return {
      ...chat,
      serverId: match.serverId,
      workspaceId: match.workspaceId!,
      agentId: match.agentId,
    };
  });
  return changed ? settleComputerMoves({ ...data, chats }) : data;
}
