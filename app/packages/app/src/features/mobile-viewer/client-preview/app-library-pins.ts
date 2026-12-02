import AsyncStorage from "@/storage/legacy-key-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

const PersistedStateSchema = z.strictObject({ pinnedConnectionIds: z.array(z.string()) });

interface AppLibraryPinState {
  pinnedConnectionIds: string[];
  toggle(connectionId: string): void;
}

interface AppLibraryConnection {
  connectionId: string;
}

/**
 * Presentation order for the saved app library: pinned first in the order they were pinned,
 * then the apps this device opened most recently, then the order the host returned.
 *
 * This is a local display preference keyed only by connection id. It moves tiles around and
 * nothing else — it never adds, removes or re-grants a saved connection, and ids it no longer
 * knows about are simply ignored.
 */
export function orderAppLibraryConnections<Connection extends AppLibraryConnection>(input: {
  connections: readonly Connection[];
  pinnedConnectionIds: readonly string[];
  /** Client-local open times. Absent means nothing has been opened on this device yet. */
  lastOpenedAt?: Readonly<Record<string, number>>;
}): Connection[] {
  const lastOpenedAt = input.lastOpenedAt ?? {};
  return input.connections
    .map((connection, index) => ({ connection, index }))
    .sort((left, right) => {
      const leftPin = input.pinnedConnectionIds.indexOf(left.connection.connectionId);
      const rightPin = input.pinnedConnectionIds.indexOf(right.connection.connectionId);
      const leftPinned = leftPin >= 0;
      const rightPinned = rightPin >= 0;
      if (leftPinned !== rightPinned) return leftPinned ? -1 : 1;
      if (leftPinned && rightPinned) return leftPin - rightPin;
      const leftOpened = lastOpenedAt[left.connection.connectionId] ?? Number.NEGATIVE_INFINITY;
      const rightOpened = lastOpenedAt[right.connection.connectionId] ?? Number.NEGATIVE_INFINITY;
      if (leftOpened !== rightOpened) return rightOpened - leftOpened;
      return left.index - right.index;
    })
    .map(({ connection }) => connection);
}

export const useAppLibraryPins = create<AppLibraryPinState>()(
  persist(
    (set) => ({
      pinnedConnectionIds: [],
      toggle: (connectionId) =>
        set((state) => ({
          pinnedConnectionIds: state.pinnedConnectionIds.includes(connectionId)
            ? state.pinnedConnectionIds.filter((id) => id !== connectionId)
            : [...state.pinnedConnectionIds, connectionId],
        })),
    }),
    {
      name: "amble-app-library-pins-v1",
      storage: createValidatedPersistStorage(AsyncStorage, PersistedStateSchema),
      partialize: ({ pinnedConnectionIds }) => ({ pinnedConnectionIds }),
      merge: (persisted, current) => {
        const parsed = PersistedStateSchema.safeParse(persisted);
        return parsed.success ? { ...current, ...parsed.data } : current;
      },
    },
  ),
);

/** Stored recents are bounded so the key cannot grow with every app ever opened. */
export const APP_LIBRARY_RECENTS_LIMIT = 50;

const RecentsStateSchema = z.strictObject({
  lastOpenedAt: z.record(z.string(), z.number().finite().nonnegative()),
});

interface AppLibraryRecentsState {
  lastOpenedAt: Record<string, number>;
  record(connectionId: string, openedAt?: number): void;
}

/** The most recently opened ids first, capped. Pure so the cap and order are testable. */
export function capAppLibraryRecents(
  lastOpenedAt: Readonly<Record<string, number>>,
): Record<string, number> {
  const capped: Record<string, number> = {};
  const ids = Object.keys(lastOpenedAt)
    .sort((left, right) => (lastOpenedAt[right] ?? 0) - (lastOpenedAt[left] ?? 0))
    .slice(0, APP_LIBRARY_RECENTS_LIMIT);
  for (const id of ids) capped[id] = lastOpenedAt[id] ?? 0;
  return capped;
}

/**
 * Read a persisted recents payload. Anything that is not a plain record of non-negative
 * finite timestamps is dropped whole, so a corrupt or older key cannot reorder the library.
 */
export function normalizeAppLibraryRecents(value: unknown): Record<string, number> {
  const parsed = RecentsStateSchema.safeParse(value);
  return parsed.success ? capAppLibraryRecents(parsed.data.lastOpenedAt) : {};
}

export const useAppLibraryRecents = create<AppLibraryRecentsState>()(
  persist(
    (set) => ({
      lastOpenedAt: {},
      record: (connectionId, openedAt) =>
        set((state) => ({
          lastOpenedAt: capAppLibraryRecents({
            ...state.lastOpenedAt,
            [connectionId]: openedAt ?? Date.now(),
          }),
        })),
    }),
    {
      name: "amble-app-library-recents-v1",
      storage: createValidatedPersistStorage(AsyncStorage, RecentsStateSchema),
      partialize: ({ lastOpenedAt }) => ({ lastOpenedAt }),
      merge: (persisted, current) => {
        const parsed = RecentsStateSchema.safeParse(persisted);
        return parsed.success
          ? { ...current, lastOpenedAt: capAppLibraryRecents(parsed.data.lastOpenedAt) }
          : current;
      },
    },
  ),
);

/**
 * Note that this device opened a saved app. Callers record only after the open resolved
 * without a model error, or after the native simulator was shown, so a refused or failed
 * attempt never pushes an app into the jump-back-in row.
 */
export function recordAppLibraryOpen(connectionId: string, openedAt?: number): void {
  useAppLibraryRecents.getState().record(connectionId, openedAt);
}
