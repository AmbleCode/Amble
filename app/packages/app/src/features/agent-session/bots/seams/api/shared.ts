// What the read seams share: paging in the shared screens' shape, times as ISO strings, and the
// host's Bots document with the agent each Bot's chats are bound to.
import type { SongBotsResult } from "@getpaseo/protocol/song-bots";
import { ApiError } from "../errors";
import { askHost } from "../host";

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

/** The host's Bots document. */
export async function readBotsDocument(): Promise<{ generation: number; document: BotsDocument }> {
  const result = await askHost((client) => client.songBots({ action: "get" }));
  if (result.type !== "document" && result.type !== "removed") {
    throw new ApiError("The Bots list could not be read.", 409, "SONG_BOTS_UNREADABLE");
  }
  return { generation: result.generation, document: result.document };
}

/** A Bot's chats, newest first. */
export function chatsOf(document: BotsDocument, botId: string): SongChat[] {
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
