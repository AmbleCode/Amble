import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { isIncomingCallSetting, type IncomingCallSetting } from "./incoming";

interface IncomingCallPrefsState {
  /** By Bot id. A missing Bot is Off. */
  settings: Record<string, IncomingCallSetting>;
  setSetting(botId: string, setting: IncomingCallSetting): void;
}

/** Device-local: a computer never learns or changes whether this device rings. */
export const useIncomingCallPrefsStore = create<IncomingCallPrefsState>()(
  persist(
    (set) => ({
      settings: {},
      setSetting: (botId, setting) =>
        set((current) => {
          if (setting === "off") {
            if (!(botId in current.settings)) return current;
            const { [botId]: _removed, ...rest } = current.settings;
            return { settings: rest };
          }
          return { settings: { ...current.settings, [botId]: setting } };
        }),
    }),
    {
      name: "bot-incoming-calls",
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      // Unknown values from a damaged or newer store are dropped, which is Off.
      merge: (persisted, current) => {
        const raw = (persisted as { settings?: unknown } | undefined)?.settings;
        const settings: Record<string, IncomingCallSetting> = {};
        if (raw && typeof raw === "object")
          for (const [botId, value] of Object.entries(raw as Record<string, unknown>))
            if (isIncomingCallSetting(value) && value !== "off") settings[botId] = value;
        return { ...current, settings };
      },
    },
  ),
);
