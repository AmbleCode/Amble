import AsyncStorage from "@react-native-async-storage/async-storage";
import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

/** At most 64 projects plus the heading for the other bots. */
const FOLD_LIMIT = 65;

const PersistedFoldsSchema = z.object({ folded: z.array(z.string().max(120)).max(FOLD_LIMIT) });

interface BotHeadingFoldState {
  /** Folded headings by key, on this device only. A project keeps its fold when it is renamed. */
  folded: string[];
  toggle(key: string): void;
}

export const useBotHeadingFoldStore = create<BotHeadingFoldState>()(
  persist<BotHeadingFoldState, [], [], z.infer<typeof PersistedFoldsSchema>>(
    (set) => ({
      folded: [],
      toggle: (key) =>
        set((state) => ({
          folded: state.folded.includes(key)
            ? state.folded.filter((entry) => entry !== key)
            : [...state.folded, key].slice(-FOLD_LIMIT),
        })),
    }),
    {
      name: "amble-bots-folded-headings",
      storage: createValidatedPersistStorage(AsyncStorage, PersistedFoldsSchema),
      partialize: (state) => ({ folded: state.folded }),
    },
  ),
);
