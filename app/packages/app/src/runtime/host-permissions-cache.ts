import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

/**
 * Last granted permission set per paired computer on this device.
 *
 * The live session's `server_info.permissions` disappear when the computer is
 * asleep, offline, or the app restarted. Presentation gates for administration
 * would then hide Settings; the owner-facing recovery actions (Overview, remote
 * wake, reconnect, forget, re-pair) are never role-gated, and the cached level
 * only lets the administration panels that the person already had stay visible
 * while the host cannot be reached.
 *
 * Rules (the host still authorizes every request; this feeds presentation only):
 * - The entry is per computer on this device; storage is device-local.
 * - Every live handshake overwrites it. A reachable host that reports no
 *   permissions removes it (`reconcileLiveHostPermissions`): unknown, not "keep".
 * - It never grants more than the last live value and expires after 30 days.
 * - Revocation, unpair and removal clear it; startup prunes removed computers.
 * - A backwards wall-clock jump never extends it: the persisted clock floor
 *   records the latest time this cache observed, and an earlier `now` makes every
 *   entry unknown until a live handshake re-anchors it.
 */
export const HOST_PERMISSIONS_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** A live contact within this window does not rewrite storage; TTL slides on live contact. */
export const HOST_PERMISSIONS_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** Ordinary clock correction smaller than this is not treated as a backwards jump. */
export const HOST_PERMISSIONS_CLOCK_TOLERANCE_MS = 2 * 60 * 1000;
/** Advance the persisted clock floor at most this often outside live records. */
export const HOST_PERMISSIONS_CLOCK_TOUCH_INTERVAL_MS = 60 * 1000;

export interface CachedHostPermissions {
  permissions: string[];
  recordedAt: number;
  expiresAt: number;
}

const CachedHostPermissionsSchema = z.strictObject({
  permissions: z.array(z.string()),
  recordedAt: z.number().int().nonnegative(),
  expiresAt: z.number().int().nonnegative(),
});

const PersistedHostPermissionsSchema = z.strictObject({
  entries: z.record(z.string(), CachedHostPermissionsSchema),
  clockFloor: z.number().int().nonnegative().optional(),
});

type PersistedHostPermissionsState = z.infer<typeof PersistedHostPermissionsSchema>;

interface HostPermissionsCacheState extends PersistedHostPermissionsState {
  record: (serverId: string, permissions: readonly string[], now?: number) => void;
  forget: (serverId: string) => void;
  prune: (keepServerIds: readonly string[], now?: number) => void;
  touchClock: (now?: number) => void;
}

function normalizePermissions(permissions: readonly string[]): string[] {
  const unique = new Set<string>();
  for (const permission of permissions) {
    const value = permission.trim();
    if (value) unique.add(value);
  }
  return [...unique].sort();
}

function samePermissions(left: readonly string[], right: readonly string[]): boolean {
  return (
    left.length === right.length && left.every((permission, index) => permission === right[index])
  );
}

/** True when `now` is earlier than the latest time this cache observed. */
export function hostPermissionsClockWentBackwards(
  now: number,
  clockFloor: number | undefined,
): boolean {
  return clockFloor !== undefined && now < clockFloor - HOST_PERMISSIONS_CLOCK_TOLERANCE_MS;
}

/**
 * Expired, missing, or clock-suspect entries are unknown. Unknown is not
 * allowed: administration stays hidden, recovery actions remain available.
 */
export function readCachedHostPermissions(
  entries: Readonly<Record<string, CachedHostPermissions>>,
  serverId: string | null | undefined,
  now: number = Date.now(),
  clockFloor?: number,
): string[] | undefined {
  if (!serverId) return undefined;
  const entry = entries[serverId];
  if (!entry) return undefined;
  if (hostPermissionsClockWentBackwards(now, clockFloor)) return undefined;
  if (entry.recordedAt - now > HOST_PERMISSIONS_CLOCK_TOLERANCE_MS) return undefined;
  if (entry.expiresAt <= now) return undefined;
  return entry.permissions;
}

export const useHostPermissionsCache = create<HostPermissionsCacheState>()(
  persist(
    (set, get) => ({
      entries: {},
      clockFloor: undefined,
      record: (serverId, permissions, now = Date.now()) => {
        if (!serverId) return;
        const normalized = normalizePermissions(permissions);
        const { entries, clockFloor } = get();
        const current = entries[serverId];
        const clockSuspect = hostPermissionsClockWentBackwards(now, clockFloor);
        if (
          current &&
          !clockSuspect &&
          samePermissions(current.permissions, normalized) &&
          now >= current.recordedAt &&
          now - current.recordedAt < HOST_PERMISSIONS_REFRESH_INTERVAL_MS
        ) {
          get().touchClock(now);
          return;
        }
        // A live handshake is authoritative: it re-anchors the entry and the clock
        // floor to this reading even after a backwards clock correction.
        set((state) => ({
          entries: {
            ...state.entries,
            [serverId]: {
              permissions: normalized,
              recordedAt: now,
              expiresAt: now + HOST_PERMISSIONS_CACHE_TTL_MS,
            },
          },
          clockFloor: clockSuspect ? now : Math.max(state.clockFloor ?? 0, now),
        }));
      },
      forget: (serverId) => {
        if (!get().entries[serverId]) return;
        set((state) => {
          const entries = { ...state.entries };
          delete entries[serverId];
          return { entries };
        });
      },
      prune: (keepServerIds, now = Date.now()) => {
        const keep = new Set(keepServerIds);
        const { entries, clockFloor } = get();
        const clockSuspect = hostPermissionsClockWentBackwards(now, clockFloor);
        const next: Record<string, CachedHostPermissions> = {};
        let changed = false;
        for (const [serverId, entry] of Object.entries(entries)) {
          // Entries cannot be judged against a clock that moved backwards; keep
          // them (reads treat them as unknown) and drop only removed computers.
          if (keep.has(serverId) && (clockSuspect || entry.expiresAt > now)) next[serverId] = entry;
          else changed = true;
        }
        if (changed) set({ entries: next });
        get().touchClock(now);
      },
      touchClock: (now = Date.now()) => {
        const floor = get().clockFloor;
        if (hostPermissionsClockWentBackwards(now, floor)) return;
        if (floor !== undefined && now - floor < HOST_PERMISSIONS_CLOCK_TOUCH_INTERVAL_MS) return;
        set({ clockFloor: Math.max(floor ?? 0, now) });
      },
    }),
    {
      name: "amble-host-permissions-cache",
      storage: createValidatedPersistStorage(AsyncStorage, PersistedHostPermissionsSchema),
      partialize: (state) => ({ entries: state.entries, clockFloor: state.clockFloor }),
      version: 1,
    },
  ),
);

/** Record a live permission list; a reachable host that reports none is unknown-live. */
export function reconcileLiveHostPermissions(
  serverId: string,
  permissions: readonly string[] | null | undefined,
): void {
  if (!serverId) return;
  const cache = useHostPermissionsCache.getState();
  if (permissions) cache.record(serverId, permissions);
  else cache.forget(serverId);
}

export function forgetHostPermissions(serverId: string): void {
  useHostPermissionsCache.getState().forget(serverId);
}

/**
 * Drop entries for computers that are no longer saved. Runs after storage has
 * hydrated so a late hydration cannot resurrect pruned entries.
 */
export function pruneHostPermissionsCache(keepServerIds: readonly string[]): void {
  const run = () => useHostPermissionsCache.getState().prune(keepServerIds);
  if (useHostPermissionsCache.persist.hasHydrated()) run();
  else {
    const unsubscribe = useHostPermissionsCache.persist.onFinishHydration(() => {
      unsubscribe();
      run();
    });
  }
}

/** Presentation level for one computer: live, last-granted, or unknown. */
export type HostPermissionsLevel =
  | { source: "live"; permissions: readonly string[] | undefined }
  | { source: "cached"; permissions: readonly string[] }
  | { source: "unknown"; permissions: undefined };

/**
 * Resolve the level a presentation gate should use. A session that has had a
 * handshake is live: missing live permissions are unknown and never fall back to
 * an older cached grant. Without a handshake (asleep, offline, fresh start) the
 * cached grant applies until it expires.
 */
export function resolveHostPermissionsLevel(input: {
  handshakeReceived: boolean;
  livePermissions: readonly string[] | undefined;
  cachedPermissions: readonly string[] | undefined;
}): HostPermissionsLevel {
  if (input.handshakeReceived) return { source: "live", permissions: input.livePermissions };
  if (input.cachedPermissions) return { source: "cached", permissions: input.cachedPermissions };
  return { source: "unknown", permissions: undefined };
}
