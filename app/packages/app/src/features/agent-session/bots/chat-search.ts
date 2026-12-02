import type { DotChat, DotsData } from "./model";
import {
  currentBotsChatMetadata,
  botsChatTargetKey,
  type BotsChatMetadata,
} from "./chat-sync/controller";

/** A saved binding must still exist before a result can select or open it. */
export function currentSavedBotsChat(data: DotsData, expected: DotChat): DotChat | null {
  if (!data.dots.some((dot) => dot.id === expected.dotId)) return null;
  return (
    data.chats.find(
      (chat) =>
        botsChatTargetKey(chat) === botsChatTargetKey(expected) &&
        chat.pageId === expected.pageId &&
        chat.pageRevision === expected.pageRevision,
    ) ?? null
  );
}

/** Local saved titles only; searching never widens the metadata reader's scope. */
export function searchBotsChats(
  data: DotsData,
  query: string,
  metadata: Readonly<Record<string, BotsChatMetadata>>,
  limit: number,
) {
  const text = query.trim().toLocaleLowerCase();
  const dots = new Map(data.dots.map((dot) => [dot.id, dot]));
  const matches = data.chats.filter((chat) => {
    if (!text) return chat.dotId === data.selectedDotId;
    const dot = dots.get(chat.dotId);
    if (!dot) return false;
    const cached = currentBotsChatMetadata(chat, metadata);
    return [chat.title, cached?.title ?? "", dot.name].some((title) =>
      title.toLocaleLowerCase().includes(text),
    );
  });
  const boundedLimit = Math.min(512, Math.max(1, Math.floor(limit) || 1));
  return {
    searching: Boolean(text),
    total: matches.length,
    rows: matches
      .toReversed()
      .slice(0, boundedLimit)
      .map((chat) => {
        const cached = currentBotsChatMetadata(chat, metadata);
        return {
          chat,
          metadata: cached,
          title: cached?.title || chat.title,
          specialist: dots.get(chat.dotId)?.name ?? "",
          updatedAt: cached?.updatedAt ?? chat.createdAt,
        };
      }),
  };
}
