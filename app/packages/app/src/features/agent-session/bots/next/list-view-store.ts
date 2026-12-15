// How this device lists Bots in the selector: one row each (the default) or a compact grid. It is a
// view choice only, under its own key, so older releases read the Bots data exactly as before.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

export type BotListView = "list" | "grid";

const PersistedViewSchema = z.object({ view: z.enum(["list", "grid"]) });

interface BotListViewState {
  view: BotListView;
  toggle(): void;
}

export const useBotListViewStore = create<BotListViewState>()(
  persist<BotListViewState, [], [], z.infer<typeof PersistedViewSchema>>(
    (set) => ({
      view: "list",
      toggle: () => set((state) => ({ view: state.view === "list" ? "grid" : "list" })),
    }),
    {
      name: "amble-bots-list-view",
      storage: createValidatedPersistStorage(AsyncStorage, PersistedViewSchema),
      partialize: (state) => ({ view: state.view }),
    },
  ),
);
