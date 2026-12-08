import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface BotsRosterPreferencesState {
  /** Bots kept at the top of the Bots list on this device. */
  pinned: Record<string, true>;
  /** Bots taken off this device's Bots list. Their chats stay readable. */
  hidden: Record<string, true>;
  setPinned(botId: string, value: boolean): void;
  setHidden(botId: string, value: boolean): void;
}

export type { BotsRosterPreferencesState };

function toggle(map: Record<string, true>, botId: string, value: boolean) {
  if (value === Boolean(map[botId])) return map;
  if (value) return { ...map, [botId]: true as const };
  const { [botId]: _removed, ...rest } = map;
  return rest;
}

/**
 * Device-local view preferences for the Bots list: nothing here reaches a host, grants nothing or
 * changes a Bot. A damaged or newer store drops every value it cannot read, which hides and unpins
 * nothing.
 */
export const useBotsRosterPreferences = create<BotsRosterPreferencesState>()(
  persist(
    (set) => ({
      pinned: {},
      hidden: {},
      setPinned: (botId, value) =>
        set((current) => ({ pinned: toggle(current.pinned, botId, value) })),
      setHidden: (botId, value) =>
        set((current) => ({ hidden: toggle(current.hidden, botId, value) })),
    }),
    {
      name: "bots-roster-preferences",
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      merge: (persisted, current) => {
        const raw = (persisted ?? {}) as { pinned?: unknown; hidden?: unknown };
        const onlyTrue = (value: unknown): Record<string, true> => {
          if (!value || typeof value !== "object") return {};
          const clean: Record<string, true> = {};
          for (const [botId, kept] of Object.entries(value as Record<string, unknown>))
            if (kept === true) clean[botId] = true;
          return clean;
        };
        return { ...current, pinned: onlyTrue(raw.pinned), hidden: onlyTrue(raw.hidden) };
      },
    },
  ),
);
