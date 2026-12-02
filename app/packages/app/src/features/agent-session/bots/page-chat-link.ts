import type { DotsData, Page, BotsProvenance } from "./model";

/**
 * Pure rules for the two-way link between a saved Bots page and the chat that made it.
 * Nothing here talks to a host: callers pass what they know and get a truthful state back.
 */

/** What the computer said when asked about the source chat. "unknown" means not asked yet. */
export type BotsChatProbe = "unknown" | "present" | "missing" | "archived" | "unreadable";

export type BotsChatLinkBlock =
  | "host-offline"
  | "chat-removed"
  | "chat-archived"
  | "check-failed"
  | "page-deleted"
  | "space-unlinked";

export type BotsPageChatLink =
  | { kind: "hidden" }
  | { kind: "checking" }
  | { kind: "ready" }
  | { kind: "disabled"; reason: BotsChatLinkBlock; message: string };

export const SONG_CHAT_LINK_MESSAGES: Record<BotsChatLinkBlock, string> = {
  "host-offline": "Its computer is offline. Reconnect it to open the chat.",
  "chat-removed": "That chat no longer exists on its computer.",
  "chat-archived": "That chat was archived. Restore it from History to open it.",
  "check-failed": "Could not check that chat. Try again in a moment.",
  "page-deleted": "This page was deleted.",
  "space-unlinked": "This page's Space is no longer linked to its computer.",
};

const blocked = (reason: BotsChatLinkBlock): BotsPageChatLink => ({
  kind: "disabled",
  reason,
  message: SONG_CHAT_LINK_MESSAGES[reason],
});

/** Classify a fetchAgent response. A thrown request is "unreadable", never "missing". */
export function classifyBotsChatProbe(
  result: { agent: { archivedAt?: string | null } } | null | undefined,
): BotsChatProbe {
  if (!result) return "missing";
  return result.agent.archivedAt ? "archived" : "present";
}

/** Page to chat. Hidden when the page has no recorded chat; otherwise never a dead button. */
export function resolveBotsPageChatLink(
  page: Pick<Page, "provenance">,
  input: { hostOnline: boolean; probe: BotsChatProbe },
): BotsPageChatLink {
  if (!page.provenance) return { kind: "hidden" };
  if (!input.hostOnline) return blocked("host-offline");
  switch (input.probe) {
    case "unknown":
      return { kind: "checking" };
    case "missing":
      return blocked("chat-removed");
    case "archived":
      return blocked("chat-archived");
    case "unreadable":
      return blocked("check-failed");
    case "present":
      return { kind: "ready" };
  }
}

/** The chat that last changed the page is the one the page links to. */
export function isLatestEditor(
  page: Pick<Page, "provenance">,
  source: Pick<BotsProvenance, "serverId" | "agentId">,
): boolean {
  return (
    page.provenance?.serverId === source.serverId && page.provenance.agentId === source.agentId
  );
}

export interface BotsChatPageTarget {
  serverId: string;
  agentId: string;
}

/**
 * Chat to page, for a tool result that created or edited a page.
 * `editedByAnotherChat` is informational: the page still opens, but a later chat changed it.
 */
export function resolveBotsChatPageLink(
  data: Pick<DotsData, "spaces" | "chats" | "pages">,
  chat: BotsChatPageTarget,
  result: { pageId: string; spaceId: string; deleted: boolean },
  input: { hostOnline: boolean },
): BotsPageChatLink & { editedByAnotherChat?: boolean } {
  if (result.deleted) return blocked("page-deleted");
  // A chat removed from Bots (or still being created) has no saved link to return to.
  const bound = data.chats.some(
    (entry) => entry.serverId === chat.serverId && entry.agentId === chat.agentId,
  );
  if (!bound) return blocked("chat-removed");
  const linked = data.spaces.some(
    (space) =>
      space.hostBinding?.serverId === chat.serverId &&
      (space.hostBinding.spaceId ?? space.id) === result.spaceId,
  );
  if (!linked) return blocked("space-unlinked");
  if (!input.hostOnline) return blocked("host-offline");
  const latest = data.pages.find((page) => page.id === result.pageId)?.provenance;
  return {
    kind: "ready",
    ...(latest && !(latest.serverId === chat.serverId && latest.agentId === chat.agentId)
      ? { editedByAnotherChat: true }
      : {}),
  };
}
