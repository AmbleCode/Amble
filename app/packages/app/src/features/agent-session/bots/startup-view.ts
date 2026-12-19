import type { DotChat, DotsData } from "./model";

export type BotsStartupView = "pending" | "conversation" | "intro";
type HostStatus = "idle" | "connecting" | "online" | "offline" | "error";

/** The chat the automatic restore opens for a specialist: its most recent saved link. */
export function latestBotsChat(data: DotsData, dotId: string): DotChat | undefined {
  return data.chats.toReversed().find((entry) => entry.dotId === dotId);
}

/**
 * The chat returning to a specialist opens: the one the person last had open for it, else its
 * most recent saved link. Null means the person left it on the empty start composer.
 */
export function restoredBotsChat(data: DotsData, dotId: string): DotChat | null {
  const remembered = data.lastChatByDot?.[dotId];
  if (remembered === null) return null;
  if (remembered) {
    const saved = data.chats.find((entry) => entry.dotId === dotId && entry.draftId === remembered);
    if (saved) return saved;
  }
  return latestBotsChat(data, dotId) ?? null;
}

export function botsRestoreKey(chat: Pick<DotChat, "dotId" | "draftId">): string {
  return `${chat.dotId}:${chat.draftId}`;
}

/**
 * Decides, synchronously from the saved Music links, what the selected specialist shows.
 * A specialist that already has a saved conversation never flashes the empty-start intro
 * while its conversation opens; the intro appears only once that open has settled without
 * a conversation, the person closed it, or its computer is known to be unreachable.
 */
export function resolveBotsStartup(input: {
  ready: boolean;
  data: DotsData;
  /** undefined: nothing chosen yet; null: the person closed it. */
  conversation: unknown;
  settled: ReadonlySet<string>;
  hostStatus(serverId: string): HostStatus | undefined;
}): BotsStartupView {
  const { ready, data, conversation } = input;
  if (!ready) return "pending";
  if (data.tab !== "dots" || !data.selectedDotId || data.selectedPageId) return "intro";
  if (conversation) return "conversation";
  if (conversation === null) return "intro";
  const chat = restoredBotsChat(data, data.selectedDotId);
  if (!chat || input.settled.has(botsRestoreKey(chat))) return "intro";
  if (chat.agentId && chat.serverId) {
    const status = input.hostStatus(chat.serverId);
    // Only a computer that is still connecting can yet deliver the conversation.
    if (status !== "connecting" && status !== "idle" && status !== "online") return "intro";
  }
  return "pending";
}

/** True while the selected specialist has a saved conversation that is still opening. */
export function isRestoringSavedBots(
  input: Omit<Parameters<typeof resolveBotsStartup>[0], "conversation"> & {
    conversations: Readonly<Record<string, unknown>>;
  },
): boolean {
  const dotId = input.data.selectedDotId;
  if (!input.ready || !dotId || input.data.selectedPageId) return false;
  if (!restoredBotsChat(input.data, dotId)) return false;
  return resolveBotsStartup({ ...input, conversation: input.conversations[dotId] }) === "pending";
}
