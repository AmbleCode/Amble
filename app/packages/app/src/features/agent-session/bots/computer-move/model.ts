// Continuing a Bot's chat on another computer. The history is read with the existing message Fork
// (`agent.fork_context.request`), a new chat is created there with it, and the person's chat row is
// switched over only once that chat exists. Nothing here touches the old computer's agent.
import { removeChatLinks } from "../composer-draft";
import type { DotChat, DotsData } from "../model";

/** An unsent or unconfirmed continuation of one chat on another computer. */
export interface ChatComputerMove {
  /** The chat being continued. */
  continues: string;
  /** The draft the continuation is prepared and created under. */
  draftId: string;
  serverId: string;
  title: string;
}

/**
 * Switches every chat whose continuation now exists on its new computer. The person's row keeps its
 * place, title, page and date, and takes the new computer, workspace and agent. The old agent is
 * recorded as already known, so reading that computer's Bot chats does not list it a second time.
 */
export function settleComputerMoves(data: DotsData): DotsData {
  const created = data.chats.filter(
    (row) => row.continues && row.serverId && row.workspaceId && row.agentId,
  );
  if (!created.length) return data;
  let chats = data.chats;
  const imports = new Set(data.hostBotImports ?? []);
  for (const row of created) {
    const { continues, ...own } = row;
    // A chat carried to another Bot is finished by ../bot-move, which archives the old one.
    if (chats.some((chat) => chat.draftId === continues && chat.dotId !== row.dotId)) continue;
    const old = chats.find((chat) => chat.draftId === continues && chat.dotId === row.dotId);
    if (!old) {
      chats = chats.map((chat) => (chat === row ? own : chat));
      continue;
    }
    const { draftId, serverId, workspaceId, agentId } = row;
    const switched: DotChat = { ...old, draftId, serverId, workspaceId, agentId };
    if (old.serverId && old.agentId) imports.add(JSON.stringify([old.serverId, old.agentId]));
    chats = chats.filter((chat) => chat !== row).map((chat) => (chat === old ? switched : chat));
  }
  return { ...data, chats, hostBotImports: [...imports].slice(-512) };
}

/** Drops a continuation that was not created. The chat it would have replaced is left as it is. */
export function cancelComputerMove(data: DotsData, draftId: string): DotsData {
  const removed = removeChatLinks(data, (chat) => chat.draftId === draftId && !chat.agentId);
  return {
    ...removed,
    dots: removed.dots.map((dot) => {
      if (dot.composerDraftId !== draftId) return dot;
      if (removed.chats.some((chat) => chat.draftId === draftId)) return dot;
      const { composerDraftId: _dropped, ...rest } = dot;
      return rest;
    }),
  };
}

export type ComputerMoveProblem =
  | "target-offline"
  | "source-offline"
  | "no-model"
  | "refused"
  | "busy";

export interface ComputerMovePorts {
  online(serverId: string): boolean;
  /** True while the chat is answering or waiting on the person. */
  busy(): boolean;
  /** Whether that computer has at least one provider a chat can start on. */
  hasModel(serverId: string): Promise<boolean>;
  /** The old chat's history from its own computer. Throws when that computer refuses. */
  readHistory(serverId: string, agentId: string): Promise<void>;
}

/**
 * Everything that can stop a move before anything is written: run in order, first problem wins.
 * `null` means the history has been read and the new chat can be composed.
 */
export async function checkComputerMove(
  from: { serverId: string; agentId: string },
  to: string,
  ports: ComputerMovePorts,
): Promise<ComputerMoveProblem | null> {
  if (ports.busy()) return "busy";
  if (!ports.online(to)) return "target-offline";
  if (!ports.online(from.serverId)) return "source-offline";
  try {
    if (!(await ports.hasModel(to))) return "no-model";
  } catch {
    return "target-offline";
  }
  try {
    await ports.readHistory(from.serverId, from.agentId);
  } catch {
    return "refused";
  }
  return null;
}

/** One plain sentence per problem. `from` and `to` are computer names. */
export const MOVE_PROBLEM_TEXT: Record<ComputerMoveProblem, string> = {
  "target-offline": "{{to}} is offline. This chat stays on {{from}}.",
  "source-offline": "{{from}} is offline, so this chat can't be copied yet. Nothing changed.",
  "no-model": "{{to}} has no model ready. Set one up there first. This chat stays on {{from}}.",
  refused: "{{from}} couldn't hand over this chat. Nothing changed.",
  busy: "Wait for this reply to finish, then change the computer.",
};
