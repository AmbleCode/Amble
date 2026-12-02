import AsyncStorage from "@react-native-async-storage/async-storage";
import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

const PersistedReplySpeedSchema = z.object({ shown: z.boolean() });

interface ReplySpeedState {
  /** Off until the person turns it on. Kept on this device; no host or account sees it. */
  shown: boolean;
  setShown(shown: boolean): void;
}

export const useReplySpeedStore = create<ReplySpeedState>()(
  persist<ReplySpeedState, [], [], z.infer<typeof PersistedReplySpeedSchema>>(
    (set) => ({
      shown: false,
      setShown: (shown) => set({ shown }),
    }),
    {
      name: "amble-reply-speed",
      storage: createValidatedPersistStorage(AsyncStorage, PersistedReplySpeedSchema),
      partialize: (state) => ({ shown: state.shown }),
    },
  ),
);
