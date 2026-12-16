// Whether the watch may start and answer live calls. Saved on this iPhone, on by default.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface LiveCallsSettingState {
  enabled: boolean;
  setEnabled(enabled: boolean): void;
}

export const useWatchLiveCallsSetting = create<LiveCallsSettingState>()(
  persist(
    (set) => ({
      enabled: true,
      setEnabled: (enabled) => set({ enabled }),
    }),
    { name: "amble-watch-live-calls", version: 1, storage: createJSONStorage(() => AsyncStorage) },
  ),
);
