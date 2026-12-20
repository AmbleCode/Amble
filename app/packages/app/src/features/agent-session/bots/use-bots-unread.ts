// Amble wiring for unread dots on Bots and project rooms: derives activity from the
// device's saved chats and the live agent directory, then applies the Hermes-derived
// read marks in unread.ts. No Conduit code is used in this file.
import { useEffect, useMemo } from "react";
import { useSessionStore } from "@/stores/session-store";
import type { DotsData } from "./model";
import { projectCoordinatorId } from "./project-board/model";
import { botUnread, markBotSeen, markRoomSeen, roomUnread, seedRooms, useBotsSeen } from "./unread";

let badgeCount = 0;
const badgeListeners = new Set<() => void>();
export function readBotsRoomsBadgeCount(): number {
  return badgeCount;
}
export function subscribeBotsRoomsBadge(listener: () => void): () => void {
  badgeListeners.add(listener);
  return () => {
    badgeListeners.delete(listener);
  };
}
function setBadgeCount(count: number): void {
  if (badgeCount === count) return;
  badgeCount = count;
  badgeListeners.forEach((listener) => listener());
}

function activityMs(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

/** Latest chat activity per Bot, from saved chats and live agent activity. */
export function useBotActivity(data: DotsData): ReadonlyMap<string, number> {
  const sessions = useSessionStore((state) => state.sessions);
  return useMemo(() => {
    const activity = new Map<string, number>();
    const bump = (dotId: string, at: number | undefined) => {
      if (at === undefined) return;
      activity.set(dotId, Math.max(activity.get(dotId) ?? 0, at));
    };
    for (const chat of data.chats) {
      bump(chat.dotId, chat.createdAt);
      const session = chat.serverId ? sessions?.[chat.serverId] : undefined;
      const agent = chat.agentId ? session?.agents?.get(chat.agentId) : undefined;
      bump(chat.dotId, activityMs(agent?.lastActivityAt));
    }
    return activity;
  }, [data.chats, sessions]);
}

export function roomActivity(
  data: DotsData,
  activity: ReadonlyMap<string, number>,
): ReadonlyMap<string, number> {
  const rooms = new Map<string, number>();
  for (const project of data.projects ?? []) {
    let latest = 0;
    for (const id of [projectCoordinatorId(project.id), ...project.dotIds])
      latest = Math.max(latest, activity.get(id) ?? 0);
    if (latest > 0) rooms.set(project.id, latest);
  }
  return rooms;
}

export interface BotsUnreadState {
  unreadBotIds: ReadonlySet<string>;
  unreadRoomIds: ReadonlySet<string>;
  count: number;
}

/**
 * The Bots Home unread dots: a Bot whose chat moved on since it was last seen,
 * and a project room with activity since it was last seen. Seeds each room at
 * its current activity on first sight so the feature never lights every room.
 */
export function useBotsUnread(data: DotsData): BotsUnreadState {
  const [seen, updateSeen] = useBotsSeen();
  const activity = useBotActivity(data);
  const rooms = useMemo(() => roomActivity(data, activity), [data, activity]);
  useEffect(() => {
    updateSeen((current) =>
      seedRooms(
        current,
        [...rooms.entries()].map(([projectId, activityAt]) => ({ projectId, activityAt })),
      ),
    );
  }, [rooms, updateSeen]);
  const unreadBotIds = useMemo(() => {
    const ids = new Set<string>();
    for (const dot of data.dots) if (botUnread(seen, dot.id, activity.get(dot.id))) ids.add(dot.id);
    return ids;
  }, [data.dots, seen, activity]);
  const unreadRoomIds = useMemo(() => {
    const ids = new Set<string>();
    for (const [projectId, at] of rooms) if (roomUnread(seen, projectId, at)) ids.add(projectId);
    return ids;
  }, [rooms, seen]);
  useEffect(() => {
    setBadgeCount(unreadBotIds.size + unreadRoomIds.size);
  }, [unreadBotIds, unreadRoomIds]);
  return { unreadBotIds, unreadRoomIds, count: unreadBotIds.size + unreadRoomIds.size };
}

/** Marks the open Bot chat and room as read while shown, as their activity moves. */
export function useMarkBotsSeen(
  data: DotsData,
  openBotId: string | null,
  openRoomId: string | null,
): void {
  const activity = useBotActivity(data);
  const rooms = useMemo(() => roomActivity(data, activity), [data, activity]);
  const botAt = openBotId ? activity.get(openBotId) : undefined;
  const roomAt = openRoomId ? rooms.get(openRoomId) : undefined;
  useEffect(() => {
    if (openBotId) markBotSeen(openBotId, Date.now());
    if (openRoomId) markRoomSeen(openRoomId, Date.now());
  }, [openBotId, openRoomId, botAt, roomAt]);
}
