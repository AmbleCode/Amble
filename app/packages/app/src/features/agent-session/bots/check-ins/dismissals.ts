import { useSyncExternalStore } from "react";
import AsyncStorage from "@/storage/legacy-key-storage";
import type { StateStorage } from "zustand/middleware";
import { z } from "zod";

/**
 * What the Owner turned down or hid, remembered on this device only: a declined check-in offer and
 * a hidden item. It is a view preference. It grants nothing, never travels to a host and is not
 * part of the Bots document. Reads fail closed to "nothing dismissed" (an offer or item shows again
 * rather than being lost), and a failed save keeps the choice for this run.
 */
export const CHECK_IN_DISMISSALS_KEY = "amble-check-in-dismissals-v1";
export const MAX_DISMISSALS = 300;
const documentSchema = z.strictObject({ keys: z.array(z.string().max(400)).max(MAX_DISMISSALS) });

export interface CheckInDismissals {
  getSnapshot(): ReadonlySet<string>;
  subscribe(listener: () => void): () => void;
  add(key: string): Promise<void>;
  remove(key: string): Promise<void>;
  whenReady(): Promise<void>;
}

export const offerDismissalKey = (agentId: string, subjectKey: string) =>
  `offer:${agentId}:${subjectKey}`.slice(0, 400);

export function createCheckInDismissals(
  storage: StateStorage,
  storageKey: string = CHECK_IN_DISMISSALS_KEY,
): CheckInDismissals {
  let keys: string[] = [];
  let snapshot: ReadonlySet<string> = new Set();
  const listeners = new Set<() => void>();
  const publish = (next: string[]) => {
    keys = next.slice(-MAX_DISMISSALS);
    snapshot = new Set(keys);
    for (const listener of listeners) listener();
  };
  const ready = (async () => {
    try {
      const raw = await storage.getItem(storageKey);
      if (raw === null) return;
      const parsed = documentSchema.safeParse(JSON.parse(raw));
      if (parsed.success) publish([...new Set([...parsed.data.keys, ...keys])]);
    } catch {
      // Unreadable storage leaves everything showing.
    }
  })();
  const save = async () => {
    await ready;
    try {
      await storage.setItem(storageKey, JSON.stringify({ keys }));
    } catch {
      // Remembered for this run only.
    }
  };
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    add: async (key) => {
      if (!snapshot.has(key)) publish([...keys, key]);
      await save();
    },
    remove: async (key) => {
      await ready;
      if (!snapshot.has(key)) return;
      publish(keys.filter((entry) => entry !== key));
      await save();
    },
    whenReady: () => ready,
  };
}

let device: CheckInDismissals | null = null;
/** Backed by this device's storage, created on first use rather than at import. */
export function getDeviceCheckInDismissals(): CheckInDismissals {
  device ??= createCheckInDismissals(AsyncStorage);
  return device;
}
export function resetDeviceCheckInDismissalsForTests(): void {
  device = null;
}
export function useCheckInDismissals(store: CheckInDismissals = getDeviceCheckInDismissals()) {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
