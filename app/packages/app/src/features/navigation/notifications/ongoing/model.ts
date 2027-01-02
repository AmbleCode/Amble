import type { ActivityItem } from "@/features/navigation/activity/badge-source";

export const ONGOING_CHATS_CHANNEL_ID = "amble-ongoing-chats";
export const ONGOING_CHATS_NOTIFICATION_ID = "amble-ongoing-chats";

export interface RunningChatTarget {
  serverId: string;
  agentId: string;
  title: string | null;
  focused: boolean;
  updatedAtMs: number;
}

export interface OngoingChatsNotification {
  title: string;
  body: string;
  count: number;
  data: {
    serverId: string;
    agentId: string;
    reason: "ongoing";
  };
  signature: string;
}

/**
 * Picks the currently running chats from the shared Activity projection, sorting any focused
 * chat first so tapping the ongoing notification reopens the chat the person was just using.
 */
export function selectRunningChats(
  items: readonly ActivityItem[],
  focusedByServer: Readonly<Record<string, string | null | undefined>> = {},
): RunningChatTarget[] {
  return items
    .filter((item) => item.state === "running")
    .map((item) => {
      const title = item.title?.trim() || null;
      return {
        serverId: item.serverId,
        agentId: item.agentId,
        title,
        focused: focusedByServer[item.serverId] === item.agentId,
        updatedAtMs: item.attentionTimestamp?.getTime() ?? 0,
      };
    })
    .sort((a, b) => {
      if (a.focused !== b.focused) return a.focused ? -1 : 1;
      if (a.updatedAtMs !== b.updatedAtMs) return b.updatedAtMs - a.updatedAtMs;
      if (a.serverId !== b.serverId) return a.serverId.localeCompare(b.serverId);
      return a.agentId.localeCompare(b.agentId);
    });
}

/** Builds the quiet ongoing Android notification content for running chats, or null when idle. */
export function buildOngoingChatsNotification(
  chats: readonly RunningChatTarget[],
): OngoingChatsNotification | null {
  if (chats.length === 0) return null;
  const primary = chats[0]!;
  const count = chats.length;
  const title = count === 1 ? "Chat running" : `${count} chats running`;
  const remaining = count - 1;
  const body =
    count === 1
      ? (primary.title ?? "Tap to reopen the chat.")
      : primary.title
        ? `${primary.title} and ${remaining} more`
        : "Tap to reopen a chat.";
  const data = {
    serverId: primary.serverId,
    agentId: primary.agentId,
    reason: "ongoing" as const,
  };
  const signature = JSON.stringify({
    count,
    serverId: primary.serverId,
    agentId: primary.agentId,
    title,
    body,
  });
  return { title, body, count, data, signature };
}

/**
 * Which running-chats notification Android gets. With Live status off, a phone has what it always
 * had: the quiet notification, or nothing in an F-Droid build.
 */
export function ongoingChatsNotificationKind(input: {
  liveStatusSupported: boolean;
  liveStatus: boolean;
  fdroid: boolean;
}): "live" | "standard" | "none" {
  if (input.liveStatusSupported && input.liveStatus) return "live";
  return input.fdroid ? "none" : "standard";
}
