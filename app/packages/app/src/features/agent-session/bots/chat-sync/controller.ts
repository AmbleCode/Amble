import type { DotChat } from "../model";

export interface BotsChatMetadataClient {
  fetchAgent(input: { agentId: string; timeout: number }): Promise<{
    agent: {
      id: string;
      workspaceId?: string;
      title?: string | null;
      updatedAt?: string;
      createdAt?: string;
      archivedAt?: string | null;
      internal?: boolean;
    };
  } | null>;
}
export interface BotsChatSyncPorts {
  current(dotId: string, chat: DotChat): boolean;
  client(serverId: string): BotsChatMetadataClient | null | undefined;
  online(serverId: string): boolean;
}
export type BotsChatMetadataState = "ready" | "archived" | "missing" | "offline" | "failed";
export interface BotsChatMetadata {
  targetKey: string;
  title: string | null;
  updatedAt: number | null;
  state: BotsChatMetadataState;
}
export interface BotsChatSyncResult {
  dotId: string;
  metadata: Record<string, BotsChatMetadata>;
  checked: number;
  totalBound: number;
}
export const botsChatTargetKey = (chat: DotChat) =>
  JSON.stringify([chat.draftId, chat.dotId, chat.serverId, chat.workspaceId, chat.agentId]);
export const botsRecentChatLinks = (
  chats: readonly DotChat[],
  dotId: string | null,
  limit: number,
) =>
  chats
    .filter((chat) => chat.dotId === dotId)
    .slice(-limit)
    .toReversed();
function timestamp(value: string | undefined): number | null {
  if (!value) return null;
  const date = Date.parse(value);
  return Number.isFinite(date) && date >= 0 ? date : null;
}
/** Read exact saved links only. This never discovers agents or mutates drafts/history. */
export async function refreshBotsChatMetadata(
  input: { dotId: string; chats: readonly DotChat[]; limit: number },
  ports: BotsChatSyncPorts,
  signal?: AbortSignal,
): Promise<BotsChatSyncResult> {
  if (
    !input.dotId ||
    input.chats.length > 512 ||
    !Number.isSafeInteger(input.limit) ||
    input.limit < 1 ||
    input.limit > 512
  )
    throw Error("SONG_CHAT_SYNC_INVALID");
  const chats = botsRecentChatLinks(input.chats, input.dotId, input.limit).map((chat) =>
    Object.assign({}, chat),
  );
  const result: BotsChatSyncResult = {
    dotId: input.dotId,
    metadata: {},
    checked: 0,
    totalBound: input.chats.filter(
      (chat) => chat.dotId === input.dotId && chat.serverId && chat.workspaceId && chat.agentId,
    ).length,
  };
  const check = (chat: DotChat) => {
    if (signal?.aborted || !ports.current(input.dotId, chat))
      throw Error("SONG_CHAT_SYNC_TARGET_CHANGED");
  };
  const read = async (chat: DotChat) => {
    check(chat);
    if (!chat.serverId || !chat.workspaceId || !chat.agentId) return;
    const serverId = chat.serverId;
    const client = ports.client(serverId);
    const entry: BotsChatMetadata = {
      targetKey: botsChatTargetKey(chat),
      title: null,
      updatedAt: null,
      state: "offline",
    };
    if (client && ports.online(serverId)) {
      try {
        const response = await client.fetchAgent({ agentId: chat.agentId, timeout: 10000 });
        check(chat);
        if (ports.client(serverId) !== client || !ports.online(serverId)) entry.state = "offline";
        else if (
          !response ||
          response.agent.internal ||
          response.agent.id !== chat.agentId ||
          response.agent.workspaceId !== chat.workspaceId
        )
          entry.state = "missing";
        else {
          entry.title = response.agent.title?.trim().slice(0, 160) || null;
          entry.updatedAt =
            timestamp(response.agent.updatedAt) ?? timestamp(response.agent.createdAt);
          entry.state = response.agent.archivedAt ? "archived" : "ready";
        }
      } catch (error) {
        check(chat);
        entry.state =
          ports.online(serverId) && ports.client(serverId) === client ? "failed" : "offline";
        // Error contents can contain private provider data; only a bounded state leaves this adapter.
        void error;
      }
    }
    check(chat);
    result.metadata[chat.draftId] = entry;
    result.checked++;
  };
  let cursor = 0;
  const worker = async () => {
    while (cursor < chats.length) {
      const chat = chats[cursor++];
      await read(chat);
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, chats.length) }, worker));
  for (const chat of chats) check(chat);
  return result;
}

/** Display metadata never changes saved ordering, canonical links or composer state. */
export function currentBotsChatMetadata(
  chat: DotChat,
  metadata: Record<string, BotsChatMetadata>,
): BotsChatMetadata | null {
  const entry = metadata[chat.draftId];
  return entry?.targetKey === botsChatTargetKey(chat) ? entry : null;
}
