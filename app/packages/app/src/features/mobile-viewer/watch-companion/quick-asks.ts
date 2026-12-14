// The sentences the person wrote on the iPhone to send to a Bot from the watch. Saved on this
// iPhone only. The watch always shows the chosen sentence for review before it sends anything.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { WATCH_MAX_QUICK_ASK, WATCH_MAX_QUICK_ASKS } from "./contract";

interface QuickAsksState {
  /** As typed, including a line that is still empty. */
  drafts: string[];
  add(): void;
  set(index: number, text: string): void;
  /** Drops the empty lines. */
  tidy(): void;
}

export const useWatchQuickAsks = create<QuickAsksState>()(
  persist(
    (set) => ({
      drafts: [],
      add: () =>
        set(({ drafts }) =>
          drafts.length < WATCH_MAX_QUICK_ASKS ? { drafts: [...drafts, ""] } : { drafts },
        ),
      set: (index, text) =>
        set(({ drafts }) => ({
          drafts: drafts.map((draft, at) =>
            at === index ? text.slice(0, WATCH_MAX_QUICK_ASK) : draft,
          ),
        })),
      tidy: () => set(({ drafts }) => ({ drafts: drafts.filter((draft) => draft.trim()) })),
    }),
    { name: "amble-watch-quick-asks", version: 1, storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** The sentences the watch is sent. */
export function watchQuickAsks(drafts: readonly string[]): string[] {
  return drafts
    .map((draft) => draft.trim().slice(0, WATCH_MAX_QUICK_ASK))
    .filter(Boolean)
    .slice(0, WATCH_MAX_QUICK_ASKS);
}
