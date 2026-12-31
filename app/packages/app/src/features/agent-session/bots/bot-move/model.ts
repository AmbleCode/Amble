// Moving a Bot's chat to another Bot. The history is read with the existing message Fork
// (`agent.fork_context.request`), a new chat is created under the other Bot with it, and the old
// chat is archived only once that chat exists.
//
// The behaviour (move everything said; the other Bot answers from then on with its own
// instructions and memory) follows CopilotKit/OpenBot's
// app/src/components/channels/move-conversation-dialog.tsx, MIT. See legal/third-party-notices.txt.
import type { Dot, DotChat, DotsData } from "../model";
import { standaloneBots } from "../project-board/model";

/** An unsent move of one chat to another Bot. */
export interface BotChatMove {
  /** The chat being moved. */
  continues: string;
  /** The draft the other Bot's chat is prepared and created under. */
  draftId: string;
  fromDotId: string;
  toDotId: string;
  /** The computer the other Bot's chat starts on. */
  serverId: string;
  title: string;
}

/** A saved row that carries a chat over from another Bot, not from another computer. */
export function isBotMove(row: DotChat, chats: readonly DotChat[]): boolean {
  return Boolean(
    row.continues &&
    chats.some((chat) => chat.draftId === row.continues && chat.dotId !== row.dotId),
  );
}

/** The Bots a chat of `fromDotId` can move to. A project's Coordinator is never one. */
export function botMoveTargets(data: DotsData, fromDotId: string): Dot[] {
  return standaloneBots(data).filter((dot) => dot.id !== fromDotId && dot.name.trim());
}

/** Rows for `dotId` whose new chat exists, so the chat it came from is ready to be archived. */
export function createdBotMoves(data: DotsData, dotId: string): DotChat[] {
  return data.chats.filter(
    (row) => row.dotId === dotId && row.agentId && isBotMove(row, data.chats),
  );
}

/** The old chat leaves its Bot's list, and the new one is an ordinary chat from here on. */
export function finishBotMove(data: DotsData, draftId: string, now: number): DotsData {
  const row = data.chats.find((chat) => chat.draftId === draftId);
  if (!row?.continues) return data;
  // The old Bot must not reopen the archived chat as the one it was last showing.
  const lastChatByDot = Object.fromEntries(
    Object.entries(data.lastChatByDot ?? {}).filter(([, chat]) => chat !== row.continues),
  );
  return {
    ...data,
    lastChatByDot,
    chats: data.chats.map((chat) => {
      if (chat.draftId === row.continues) return { ...chat, archivedAt: now };
      if (chat !== row) return chat;
      const { continues: _done, ...own } = chat;
      return own;
    }),
  };
}

export type BotMoveProblem = "busy" | "source-offline" | "refused";

export interface BotMovePorts {
  /** True while the chat is answering or waiting on the person. */
  busy(): boolean;
  online(serverId: string): boolean;
  /** Reads the old chat's history onto the new draft. Throws when its computer refuses. */
  readHistory(): Promise<void>;
}

/** Everything that can stop a move before anything is written; the first problem wins. */
export async function checkBotMove(
  fromServerId: string,
  ports: BotMovePorts,
): Promise<BotMoveProblem | null> {
  if (ports.busy()) return "busy";
  if (!ports.online(fromServerId)) return "source-offline";
  try {
    await ports.readHistory();
  } catch {
    return "refused";
  }
  return null;
}
