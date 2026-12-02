import type { Dot, DotChat, DotsData } from "./model";

/**
 * The draft a bot's composer may continue. One that already has a conversation is spent: the host
 * keeps its creation under that ID, so reusing it fails as a key conflict and the new conversation
 * is created under an ID Bots never saved, with no link, instructions or grants. An unlinked chat
 * keeps its draft so an unknown or failed send can be retried.
 */
export function retainedComposerDraftId(
  dot: Pick<Dot, "composerDraftId">,
  chats: readonly Pick<DotChat, "draftId" | "agentId">[],
): string | undefined {
  const draftId = dot.composerDraftId;
  if (!draftId || chats.some((chat) => chat.draftId === draftId && chat.agentId)) return undefined;
  return draftId;
}

/** Removes saved chat links, and any composer's hold on a draft whose link is removed. */
export function removeChatLinks(data: DotsData, remove: (chat: DotChat) => boolean): DotsData {
  const removed = new Set(data.chats.filter(remove).map((chat) => chat.draftId));
  if (removed.size === 0) return data;
  return {
    ...data,
    chats: data.chats.filter((chat) => !removed.has(chat.draftId)),
    dots: data.dots.map((dot) => {
      if (!dot.composerDraftId || !removed.has(dot.composerDraftId)) return dot;
      const { composerDraftId: _spent, ...rest } = dot;
      return rest;
    }),
  };
}
