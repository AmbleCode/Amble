// What the seams share: paging in the shared screens' shape, times as ISO strings, the host's Bots
// document with the agent each Bot's chats are bound to, and the one way the document is changed.
import type { SongBotsResult } from "@getpaseo/protocol/song-bots";
import type { SongBotAccessSnapshot } from "@getpaseo/protocol/song-connections";
import { ApiError } from "../errors";
import { askHost, currentSeamHost, requireHost, sendToHost, type SeamHost } from "../host";
import { hostFeature } from "../principal";

/** One page of `items`: `cursor` is the index to start at, as a string, and `limit` its size. */
export function page<T>(
  items: readonly T[],
  params?: { limit?: number; cursor?: string | null },
): { items: T[]; nextCursor: string | null } {
  const start = Math.max(0, Number(params?.cursor ?? 0) || 0);
  const limit = Math.max(1, Math.min(params?.limit ?? 100, 100));
  const slice = items.slice(start, start + limit);
  const next = start + slice.length;
  return { items: slice, nextCursor: next < items.length ? String(next) : null };
}

export function iso(ms: number | null | undefined): string | null {
  return typeof ms === "number" && Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export type BotsDocument = Extract<SongBotsResult, { type: "document" }>["document"];
export type SongBot = BotsDocument["bots"][number];
export type SongChat = BotsDocument["chats"][number];

/** The host's Bots document, from the host an operation pinned (the bound one by default). */
export async function readBotsDocument(
  host: SeamHost = requireHost(),
): Promise<{ generation: number; document: BotsDocument }> {
  const result = await askHost((client) => client.songBots({ action: "get" }), host);
  if (result.type !== "document" && result.type !== "removed") {
    throw new ApiError("The Bots list could not be read.", 409, "SONG_BOTS_UNREADABLE");
  }
  return { generation: result.generation, document: result.document };
}

/** A Bot's chats, newest first. */
export function chatsOf(document: Pick<BotsDocument, "chats">, botId: string): SongChat[] {
  return document.chats
    .filter((chat) => chat.dotId === botId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** The agent a Bot's knowledge is kept with: the one its newest bound chat runs. */
export function boundAgentOf(document: BotsDocument, botId: string): string | null {
  return chatsOf(document, botId).find((chat) => chat.agentId)?.agentId ?? null;
}

/** Bot id for each agent a chat binds to a Bot. */
export function botByAgent(document: BotsDocument): Map<string, string> {
  const map = new Map<string, string>();
  for (const chat of document.chats) if (chat.agentId) map.set(chat.agentId, chat.dotId);
  return map;
}

export function botNotFound(botId: string): ApiError {
  return new ApiError(`There is no Bot ${botId}.`, 404, "BOT_NOT_FOUND");
}

/**
 * Changes the host's Bots document: read it, apply `change`, save it against the generation that
 * was read. When the computer changed it first, the change is applied once more to the newer
 * document; a second clash is reported, never forced. The read and the save go to one host: if
 * another is bound in between, nothing is saved (`HOST_CHANGED`).
 */
export async function changeBotsDocument(
  change: (document: BotsDocument) => BotsDocument,
): Promise<BotsDocument> {
  const host = requireHost();
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { generation, document } = await readBotsDocument(host);
    const next = change(document);
    const result = await sendToHost(
      "SONG_BOTS_OUTCOME_UNKNOWN",
      (client) =>
        client.songBots({ action: "save", expectedGeneration: generation, document: next }),
      host,
    );
    if (result.type === "document") return result.document;
    if (result.type !== "conflict") {
      throw new ApiError("The Bots list could not be saved.", 409, "SONG_BOTS_UNREADABLE");
    }
  }
  throw new ApiError(
    "The Bots changed on this computer at the same time. Check them, then try again.",
    409,
    "SONG_BOTS_CONFLICT",
  );
}

/** A new id for a Bot or a memory, made on this device as Amble's own forms do. */
export function newId(): string {
  return globalThis.crypto.randomUUID();
}

/**
 * The agent a Bot's chat runs, on the computer an operation pinned. A chat with no agent yet, one
 * on another computer, or one that does not say which computer holds it is refused: a change is
 * only ever sent to the computer that holds the chat.
 */
export function chatAgentOnHost(
  chat: SongChat | undefined,
  host: SeamHost = requireHost(),
): string {
  if (!chat?.agentId) {
    throw new ApiError("This chat has not started yet.", 404, "CONVERSATION_NOT_STARTED");
  }
  if (!chat.serverId || chat.serverId !== host.serverId) {
    throw new ApiError(
      "This chat is on another computer. Open it there.",
      409,
      "CONVERSATION_ON_OTHER_COMPUTER",
    );
  }
  return chat.agentId;
}

/** The bound computer's connection settings, or null when it offers none or will not say. */
export async function readBotAccess(
  host: SeamHost | null = currentSeamHost(),
): Promise<SongBotAccessSnapshot | null> {
  if (!host || !hostFeature("songBotAccess")) return null;
  try {
    const result = await askHost((client) => client.songBotAccess({ action: "access_read" }), host);
    return result.type === "bot-access" ? result.access : null;
  } catch {
    // A computer that refuses the person (not the Owner) shows no connections, not a broken page.
    return null;
  }
}

export type ConnectionState = "on" | "ask" | "off" | "blocked";

/**
 * Where one connection stands for a Bot: the computer's switch for it, the Bot's own, and the
 * computer's and the Bot's mode all apply, and the narrowest one wins.
 */
export function connectionStateFor(
  access: SongBotAccessSnapshot,
  botId: string,
  name: string,
): ConnectionState | null {
  const connection = access.connections.find((entry) => entry.name === name);
  const bot = access.bots.find((entry) => entry.dotId === botId);
  const setUp = bot?.connections.find((entry) => entry.name === name);
  if (!connection || !bot || !setUp) return null;
  if (!connection.allowed || !connection.supported) return "blocked";
  if (!setUp.enabled || bot.mode === "off" || access.host.mode === "off") return "off";
  if (bot.mode === "ask" || access.host.mode === "ask") return "ask";
  return "on";
}
