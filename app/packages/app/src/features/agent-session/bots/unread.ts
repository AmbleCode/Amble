// Adapted from Hermes Conduit desktop src/renderer/src/state/botsUnread.ts (MIT),
// github.com/kaishi00/hermes-conduit-desktop at 9670763, Copyright (c) 2026 Hermes Conduit,
// and changed for Amble's device-local Bot and project room ids.
import { useCallback, useEffect, useState } from "react";

export interface BotsSeen {
  /** Activity at or before this (ms) counts as read. */
  baseline: number;
  /** Dot id -> its activity time last seen, in ms. */
  bots: Record<string, number>;
  /** Project id -> its room activity time last seen, in ms. */
  rooms: Record<string, number>;
}

const STORAGE_KEY = "amble-bots-seen-v1";
const BOTS_SEEN_EVENT = "amble:bots-seen";
const LIMIT = 2000;

let memory: string | null = null;
function storageGet(): string | null {
  try {
    if (typeof localStorage !== "undefined") return localStorage.getItem(STORAGE_KEY);
  } catch {
    // Fall back to this window's memory.
  }
  return memory;
}
function storageSet(value: string): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, value);
      return;
    }
  } catch {
    // Keep it for this window only.
  }
  memory = value;
}
function dispatchChanged(): void {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function")
    window.dispatchEvent(new Event(BOTS_SEEN_EVENT));
}
function onStorage(listener: () => void): () => void {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function")
    return () => undefined;
  const onStorageEvent = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorageEvent);
  window.addEventListener(BOTS_SEEN_EVENT, listener);
  return () => {
    window.removeEventListener("storage", onStorageEvent);
    window.removeEventListener(BOTS_SEEN_EVENT, listener);
  };
}

/** For tests: clear the saved marks. */
export function clearBotsSeen(): void {
  memory = null;
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing saved.
  }
}

export function loadBotsSeen(now = Date.now()): BotsSeen {
  try {
    const raw = JSON.parse(storageGet() ?? "null") as Partial<BotsSeen> | null;
    if (raw && typeof raw.baseline === "number") {
      const record = (value: unknown) =>
        value && typeof value === "object" ? (value as Record<string, number>) : {};
      return { baseline: raw.baseline, bots: record(raw.bots), rooms: record(raw.rooms) };
    }
  } catch {
    // A fresh start.
  }
  return { baseline: now, bots: {}, rooms: {} };
}

const newest = (record: Record<string, number>) => {
  const entries = Object.entries(record);
  return entries.length > LIMIT
    ? Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, LIMIT))
    : record;
};

export function saveBotsSeen(seen: BotsSeen): void {
  storageSet(JSON.stringify({ ...seen, bots: newest(seen.bots), rooms: newest(seen.rooms) }));
}

/** Whether the Bot's chat moved on since last seen here; never while it is open. */
export function botUnread(
  seen: BotsSeen,
  dotId: string,
  activityAt: number | undefined,
  open = false,
): boolean {
  if (open || !activityAt) return false;
  return activityAt > Math.max(seen.baseline, seen.bots[dotId] ?? 0);
}

/** The Bot as read up to `at`; the same object when that is no news. */
export function seeBot(seen: BotsSeen, dotId: string, at: number | undefined): BotsSeen {
  if (!at || at <= (seen.bots[dotId] ?? 0)) return seen;
  return { ...seen, bots: { ...seen.bots, [dotId]: at } };
}

/** Whether the room moved on since last seen here; never while it is open, nor one never seen. */
export function roomUnread(
  seen: BotsSeen,
  projectId: string,
  activityAt: number | undefined,
  open = false,
): boolean {
  if (open || activityAt === undefined) return false;
  const at = seen.rooms[projectId];
  return at !== undefined && activityAt > at;
}

/** The room as read up to `at`; the same object when that is no news. */
export function seeRoom(seen: BotsSeen, projectId: string, at: number | undefined): BotsSeen {
  if (at === undefined || at <= (seen.rooms[projectId] ?? -1)) return seen;
  return { ...seen, rooms: { ...seen.rooms, [projectId]: at } };
}

/** Each room listed for the first time read up to what it holds; the same object when none is new. */
export function seedRooms(
  seen: BotsSeen,
  rooms: readonly { projectId: string; activityAt?: number }[],
): BotsSeen {
  let next = seen;
  for (const room of rooms) {
    if (room.activityAt !== undefined && next.rooms[room.projectId] === undefined)
      next = seeRoom(next, room.projectId, room.activityAt);
  }
  return next;
}

/** Saves the Bot as read up to `at` at once, outside React state, and tells this window. */
export function markBotSeen(dotId: string, at: number): void {
  const stored = loadBotsSeen();
  const next = seeBot(stored, dotId, at);
  if (next === stored) return;
  saveBotsSeen(next);
  dispatchChanged();
}

/** Saves the room as read up to `at` at once, outside React state, and tells this window. */
export function markRoomSeen(projectId: string, at: number): void {
  const stored = loadBotsSeen();
  const next = seeRoom(stored, projectId, at);
  if (next === stored) return;
  saveBotsSeen(next);
  dispatchChanged();
}

/** Two copies as one: each Bot and room at the later of the two. */
export function mergeBotsSeen(a: BotsSeen, b: BotsSeen): BotsSeen {
  const later = (x: Record<string, number>, y: Record<string, number>) => {
    const out = { ...x };
    for (const [key, value] of Object.entries(y))
      if (!(key in out) || value > out[key]) out[key] = value;
    return out;
  };
  return {
    baseline: Math.min(a.baseline, b.baseline),
    bots: later(a.bots, b.bots),
    rooms: later(a.rooms, b.rooms),
  };
}

/** The window's read state, saved as it changes; storage events keep windows in step. */
export function useBotsSeen(): [BotsSeen, (change: (current: BotsSeen) => BotsSeen) => void] {
  const [seen, setSeen] = useState<BotsSeen>(() => {
    const loaded = loadBotsSeen();
    if (storageGet() === null) saveBotsSeen(loaded);
    return loaded;
  });
  useEffect(
    () =>
      onStorage(() => setSeen((current) => mergeBotsSeen(loadBotsSeen(current.baseline), current))),
    [],
  );
  const update = useCallback((change: (current: BotsSeen) => BotsSeen) => {
    setSeen((current) => {
      const next = change(current);
      if (next === current) return current;
      const merged = mergeBotsSeen(loadBotsSeen(next.baseline), next);
      saveBotsSeen(merged);
      return merged;
    });
  }, []);
  return [seen, update];
}
