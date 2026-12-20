import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { isIncomingCallSetting, type IncomingCallSetting } from "./incoming";

interface IncomingCallPrefsState {
  /** By Bot id. A missing Bot follows its call rules: Ring with any, else Off. */
  settings: Record<string, IncomingCallSetting>;
  setSetting(botId: string, setting: IncomingCallSetting): void;
}

/** Device-local: a computer never learns or changes whether this device rings. */
export const useIncomingCallPrefsStore = create<IncomingCallPrefsState>()(
  persist(
    (set) => ({
      settings: {},
      setSetting: (botId, setting) =>
        // Off is kept too: it outranks the Bot's call rules.
        set((current) => ({ settings: { ...current.settings, [botId]: setting } })),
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
            if (isIncomingCallSetting(value)) settings[botId] = value;
        return { ...current, settings };
      },
    },
  ),
);
