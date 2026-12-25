import { useEffect, useRef } from "react";
import { chatToOpen } from "../bot-dock/data";
import type { DotChat, DotsData } from "../model";

function canOpen(chat: DotChat): boolean {
  return Boolean(chat.agentId && chat.serverId && chat.workspaceId);
}

/**
 * The chat to show when a Bot is opened: the one the person was last in, else its newest. Null
 * means they left the Bot on an empty new chat, or it has no chat to show.
 */
export function lastChatOf(data: DotsData, botId: string): DotChat | null {
  const remembered = data.lastChatByDot?.[botId];
  if (remembered === null) return null;
  const chats = data.chats.filter((chat) => chat.dotId === botId && canOpen(chat));
  return (
    (remembered ? chatToOpen(chats, botId, remembered) : undefined) ??
    chatToOpen(chats, botId, null) ??
    null
  );
}

/** Saves which chat a Bot is showing; `draftId` null is its empty new chat. */
export function withLastChat(data: DotsData, botId: string, draftId: string | null): DotsData {
  if (data.lastChatByDot?.[botId] === draftId) return data;
  const kept = Object.entries(data.lastChatByDot ?? {}).filter(([id]) =>
    data.dots.some((dot) => dot.id === id),
  );
  return { ...data, lastChatByDot: { ...Object.fromEntries(kept), [botId]: draftId } };
}

/** Remembers the chat on screen for `botId`, on this device. */
export function useRememberLastChat(
  repository: { change(update: (data: DotsData) => DotsData): boolean },
  data: DotsData,
  botId: string,
  shownDraftId: string | null,
) {
  const remembered = data.lastChatByDot?.[botId];
  // What a Bot opens with is not always the person's choice: nothing has synced yet, or the
  // remembered chat cannot open yet and another stands in. Neither replaces the memory; the
  // next move does.
  const unchosen = shownDraftId === null || (Boolean(remembered) && remembered !== shownDraftId);
  const skipped = useRef(unchosen ? { draftId: shownDraftId } : null);
  useEffect(() => {
    if (skipped.current && skipped.current.draftId === shownDraftId) return;
    skipped.current = null;
    repository.change((current) => withLastChat(current, botId, shownDraftId));
  }, [repository, botId, shownDraftId]);
}
