import { useSyncExternalStore } from "react";
import type { StateStorage } from "zustand/middleware";
import AsyncStorage from "@/storage/legacy-key-storage";
import { BotExtrasSchema, emptyBotExtras, type BotExtras } from "./model";

export const BOT_EXTRAS_KEY = "amble-bot-extras-v1";

export interface BotExtrasStore {
  getSnapshot(): BotExtras;
  subscribe(listener: () => void): () => void;
  /** Resolves once the saved document has been read. */
  whenReady(): Promise<void>;
  /** Applies a change and saves it. Rejects, changing nothing, when the result is over a limit. */
  change(update: (current: BotExtras) => BotExtras): Promise<void>;
}

export function createBotExtrasStore(
  storage: StateStorage,
  key: string = BOT_EXTRAS_KEY,
): BotExtrasStore {
  let snapshot = emptyBotExtras();
  // A saved document this build cannot read is never written over.
  let writable = true;
  let queue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  const read = (async () => {
    try {
      const raw = await storage.getItem(key);
      if (raw === null) return;
      snapshot = BotExtrasSchema.parse(JSON.parse(raw));
      for (const listener of listeners) listener();
    } catch {
      writable = false;
    }
  })();
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    whenReady: () => read,
    change(update) {
      const run = async () => {
        await read;
        if (!writable) throw new Error("BOT_EXTRAS_UNREADABLE");
        const updated = update(snapshot);
        // Returning what was given changes nothing, so nothing is written or announced.
        if (updated === snapshot) return;
        const next = BotExtrasSchema.parse(updated);
        await storage.setItem(key, JSON.stringify(next));
        snapshot = next;
        for (const listener of listeners) listener();
      };
      const done = queue.then(run);
      queue = done.catch(() => undefined);
      return done;
    },
  };
}

export const botExtrasStore = createBotExtrasStore(AsyncStorage);

export function useBotExtras(store: BotExtrasStore = botExtrasStore): BotExtras {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
