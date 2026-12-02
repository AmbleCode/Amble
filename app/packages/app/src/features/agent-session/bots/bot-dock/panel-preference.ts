import { useSyncExternalStore } from "react";
import AsyncStorage from "@/storage/legacy-key-storage";
import type { StateStorage } from "zustand/middleware";
import { z } from "zod";

/**
 * Whether the docked Bot panel is open, remembered on this device only. It is a view
 * preference: it grants nothing, is not part of the Chords document and never travels to a
 * host. The sheet used on compact layouts is transient and is not stored here, so a phone
 * never reopens a sheet on launch.
 *
 * Reads fail closed to "closed": a missing, unreadable or invalid value never opens the panel.
 */
export const BOT_PANEL_PREFERENCE_KEY = "amble-chords-bot-panel-v1";

const documentSchema = z.strictObject({ docked: z.boolean() });

export interface BotPanelPreference {
  getSnapshot(): boolean;
  subscribe(listener: () => void): () => void;
  /** Saves the choice. The new value is visible at once; a failed save keeps it for this run. */
  setDocked(open: boolean): Promise<void>;
  whenReady(): Promise<void>;
}

export function createBotPanelPreference(storage: StateStorage): BotPanelPreference {
  let docked = false;
  let touched = false;
  const listeners = new Set<() => void>();
  const publish = (next: boolean) => {
    if (next === docked) return;
    docked = next;
    for (const listener of listeners) listener();
  };
  const ready = (async () => {
    try {
      const raw = await storage.getItem(BOT_PANEL_PREFERENCE_KEY);
      if (raw === null) return;
      const parsed = documentSchema.safeParse(JSON.parse(raw));
      // A choice made before the stored value arrived wins; the person's latest click is newer.
      if (parsed.success && !touched) publish(parsed.data.docked);
    } catch {
      // Unreadable storage leaves the panel closed.
    }
  })();
  return {
    getSnapshot: () => docked,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setDocked: async (open) => {
      touched = true;
      publish(open);
      await ready;
      try {
        await storage.setItem(BOT_PANEL_PREFERENCE_KEY, JSON.stringify({ docked: open }));
      } catch {
        // The preference stays for this run; it simply is not remembered after a restart.
      }
    },
    whenReady: () => ready,
  };
}

let device: BotPanelPreference | null = null;

/** The preference backed by this device's storage, created on first use rather than at import. */
export function getDeviceBotPanelPreference(): BotPanelPreference {
  device ??= createBotPanelPreference(AsyncStorage);
  return device;
}

export function resetDeviceBotPanelPreferenceForTests(): void {
  device = null;
}

export function useBotPanelDocked(preference: BotPanelPreference): boolean {
  return useSyncExternalStore(preference.subscribe, preference.getSnapshot, preference.getSnapshot);
}
