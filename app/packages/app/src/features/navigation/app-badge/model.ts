import { MAX_APP_BADGE_COUNT, type AppBadgeMode } from "@getpaseo/protocol/app-badge";
import type { ActivityItem } from "@/features/navigation/activity/badge-source/index";

/** One chat waiting on the person. `waits`: it needs them (approval, question or failure). */
export interface BadgeChat {
  agentId: string;
  waits: boolean;
}

/** What was last known per computer, kept so the number survives an offline computer or restart. */
export type BadgeLedger = Readonly<Record<string, readonly BadgeChat[]>>;

/** A notification still shown by the system, as far as the badge cares. */
export interface DeliveredNotification {
  id: string;
  /** Epoch milliseconds, 0 when the platform does not say. */
  receivedAt: number;
  data: unknown;
}

export interface BadgeHost {
  serverId: string;
  /** Online with a current agent directory: what it says replaces anything remembered. */
  live: boolean;
}

export const MAX_LEDGER_CHATS = 500;
export const MAX_CLEARED_NOTIFICATIONS = 200;
/** A push can arrive moments before the directory learns of it; do not retire it that early. */
export const CLEAR_AFTER_MS = 30_000;

function pushedChat(data: unknown): { serverId: string; chat: BadgeChat } | null {
  if (!data || typeof data !== "object") return null;
  const { serverId, agentId, reason } = data as Record<string, unknown>;
  if (typeof serverId !== "string" || !serverId || serverId.length > 256) return null;
  if (typeof agentId !== "string" || !agentId || agentId.length > 256) return null;
  if (reason !== "finished" && reason !== "error" && reason !== "permission") return null;
  return { serverId, chat: { agentId, waits: reason !== "finished" } };
}

/** Each chat once; a chat that waits on the person stays so. */
function joinChats(...lists: ReadonlyArray<readonly BadgeChat[]>): BadgeChat[] {
  const waits = new Map<string, boolean>();
  for (const list of lists) {
    for (const chat of list)
      waits.set(chat.agentId, chat.waits || waits.get(chat.agentId) === true);
  }
  return Array.from(waits, ([agentId, value]) => ({ agentId, waits: value })).slice(
    0,
    MAX_LEDGER_CHATS,
  );
}

/** Activity's own rows: top-level chats only, so a delegated child never counts twice. */
export function activityChats(items: readonly ActivityItem[], serverId: string): BadgeChat[] {
  return joinChats(
    items.flatMap((item) =>
      item.serverId === serverId && item.state !== "running"
        ? [{ agentId: item.agentId, waits: item.state !== "ready" }]
        : [],
    ),
  );
}

export interface BadgeResolution {
  /** What to show and remember: live computers as they are, others as last known plus pushes. */
  chats: BadgeLedger;
  /** Remembered from live data only, so a push is never mistaken for something confirmed. */
  ledger: BadgeLedger;
  /** Shown notifications a live computer has since reported read or answered. */
  cleared: Readonly<Record<string, readonly string[]>>;
}

/**
 * Join what each computer says now with what is only known from pushes.
 *
 * A computer that is not live keeps its last known chats and adds the chats named by
 * notifications still shown, except those a live reading already retired: a chat read on another
 * device keeps its notification here, and must not come back when the computer goes offline.
 */
export function resolveBadge(input: {
  hosts: readonly BadgeHost[];
  items: readonly ActivityItem[];
  ledger: BadgeLedger;
  cleared: Readonly<Record<string, readonly string[]>>;
  delivered: readonly DeliveredNotification[];
  now: number;
}): BadgeResolution {
  const chats: Record<string, BadgeChat[]> = {};
  const ledger: Record<string, readonly BadgeChat[]> = {};
  const cleared: Record<string, string[]> = {};
  for (const { serverId, live } of input.hosts) {
    const shown = input.delivered.flatMap((notification) => {
      const pushed = pushedChat(notification.data);
      return pushed?.serverId === serverId ? [{ ...notification, chat: pushed.chat }] : [];
    });
    const shownIds = new Set(shown.map((notification) => notification.id));
    // A notification the system no longer shows needs no memory.
    const retired = new Set(
      (input.cleared[serverId] ?? []).filter((notificationId) => shownIds.has(notificationId)),
    );
    if (live) {
      const current = activityChats(input.items, serverId);
      const waiting = new Set(current.map((chat) => chat.agentId));
      for (const notification of shown) {
        if (waiting.has(notification.chat.agentId)) retired.delete(notification.id);
        else if (input.now - notification.receivedAt >= CLEAR_AFTER_MS) {
          retired.add(notification.id);
        }
      }
      chats[serverId] = current;
      ledger[serverId] = current;
    } else {
      const remembered = input.ledger[serverId] ?? [];
      chats[serverId] = joinChats(
        remembered,
        shown.filter(({ id }) => !retired.has(id)).map((notification) => notification.chat),
      );
      ledger[serverId] = remembered;
    }
    if (retired.size > 0) cleared[serverId] = [...retired].slice(-MAX_CLEARED_NOTIFICATIONS);
  }
  return { chats, ledger, cleared };
}

export function countBadgeChats(chats: readonly BadgeChat[], mode: AppBadgeMode): number {
  if (mode === "off") return 0;
  return mode === "unread" ? chats.length : chats.filter((chat) => chat.waits).length;
}

export function countBadge(chats: BadgeLedger, mode: AppBadgeMode): number {
  const total = Object.values(chats).reduce((sum, list) => sum + countBadgeChats(list, mode), 0);
  return Math.min(total, MAX_APP_BADGE_COUNT);
}

/** What one computer is told to add to its own count: everything waiting on the others. */
export function otherComputersCount(
  chats: BadgeLedger,
  serverId: string,
  mode: AppBadgeMode,
): number {
  const { [serverId]: _own, ...others } = chats;
  return countBadge(others, mode);
}
