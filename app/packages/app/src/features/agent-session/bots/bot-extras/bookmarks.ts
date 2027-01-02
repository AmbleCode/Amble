// Saved messages. Adapted from paseo-bots (MIT, Copyright (c) 2026 Ondrej Rehacek,
// github.com/oliexe/paseo-bots, commit cb48d0c, shared/bookmarks.ts; full notice:
// legal/licenses/paseo-bots-MIT.txt). Modified by Amble: kept on the device with a text excerpt.
import { BOOKMARK_LIMIT, type BotBookmark, type BotExtras } from "./model";

export const EXCERPT_CHARS = 600;

export function findBookmark(
  extras: Pick<BotExtras, "bookmarks">,
  message: { serverId: string; agentId: string; messageId: string },
): BotBookmark | undefined {
  return extras.bookmarks.find(
    (entry) =>
      entry.serverId === message.serverId &&
      entry.agentId === message.agentId &&
      entry.messageId === message.messageId,
  );
}

/** Saves the message, or removes it when it is already saved. The oldest make room. */
export function toggleBookmark(extras: BotExtras, bookmark: BotBookmark): BotExtras {
  const saved = findBookmark(extras, bookmark);
  if (saved) return removeBookmark(extras, saved.id);
  const text = bookmark.text.trim().slice(0, EXCERPT_CHARS);
  if (!text) return extras;
  return {
    ...extras,
    bookmarks: [{ ...bookmark, text }, ...extras.bookmarks].slice(0, BOOKMARK_LIMIT),
  };
}

export function removeBookmark(extras: BotExtras, id: string): BotExtras {
  return { ...extras, bookmarks: extras.bookmarks.filter((entry) => entry.id !== id) };
}
