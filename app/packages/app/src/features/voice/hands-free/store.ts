import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_SETTINGS, readSettings, type HandsFreeSettings } from "./model";

interface HandsFreeState extends HandsFreeSettings {
  update(change: Partial<HandsFreeSettings>): void;
}

/** Device-local: a computer never learns or changes how this phone is controlled. */
export const useHandsFreeStore = create<HandsFreeState>()(
  persist((set) => ({ ...DEFAULT_SETTINGS, update: (change) => set(change) }), {
    name: "hands-free-voice",
    version: 1,
    storage: createJSONStorage(() => AsyncStorage),
    merge: (persisted, current) => ({ ...current, ...readSettings(persisted) }),
  }),
);
