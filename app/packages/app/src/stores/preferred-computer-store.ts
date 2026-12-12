import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

const PreferredComputerSchema = z.strictObject({ serverId: z.string().nullable() });

interface PreferredComputerState {
  /** The computer the person picked for new chats; null until they pick one. */
  serverId: string | null;
  select(serverId: string): void;
}

export const usePreferredComputer = create<PreferredComputerState>()(
  persist(
    (set) => ({
      serverId: null,
      select: (serverId) => set({ serverId }),
    }),
    {
      name: "preferred-computer",
      version: 1,
      storage: createValidatedPersistStorage(AsyncStorage, PreferredComputerSchema),
      partialize: (state) => ({ serverId: state.serverId }),
    },
  ),
);
