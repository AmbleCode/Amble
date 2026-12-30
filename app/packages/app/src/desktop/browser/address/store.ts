import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import AsyncStorage from "@/storage/legacy-key-storage";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import { withTitle, withVisit, type RecentPage } from "./recents";
import { DEFAULT_SEARCH_ENGINE, type SearchEngine } from "./resolve";

interface BrowserAddressState {
  searchEngine: SearchEngine;
  /** Visited pages on this device, one list per browser profile like its cookies. */
  pagesByProfile: Record<string, RecentPage[]>;
  setSearchEngine: (engine: SearchEngine) => void;
  recordVisit: (profile: string, url: string) => void;
  recordTitle: (profile: string, url: string, title: string) => void;
  clearPages: () => void;
}

const PersistedSchema = z.strictObject({
  searchEngine: z.enum(["duckduckgo", "google", "bing", "brave"]).catch(DEFAULT_SEARCH_ENGINE),
  pagesByProfile: z
    .record(
      z.string(),
      z.array(
        z.strictObject({
          at: z.number(),
          title: z.string(),
          url: z.string(),
          visits: z.number(),
        }),
      ),
    )
    .catch({}),
});

export const useBrowserAddressStore = create<BrowserAddressState>()(
  persist(
    (set) => ({
      searchEngine: DEFAULT_SEARCH_ENGINE,
      pagesByProfile: {},
      setSearchEngine: (searchEngine) => set({ searchEngine }),
      recordVisit: (profile, url) =>
        set((state) => ({
          pagesByProfile: {
            ...state.pagesByProfile,
            [profile]: withVisit(state.pagesByProfile[profile] ?? [], url, Date.now()),
          },
        })),
      recordTitle: (profile, url, title) =>
        set((state) => ({
          pagesByProfile: {
            ...state.pagesByProfile,
            [profile]: withTitle(state.pagesByProfile[profile] ?? [], url, title),
          },
        })),
      clearPages: () => set({ pagesByProfile: {} }),
    }),
    {
      name: "browser-address",
      version: 1,
      storage: createValidatedPersistStorage(() => AsyncStorage, PersistedSchema),
      partialize: (state) => ({
        searchEngine: state.searchEngine,
        pagesByProfile: state.pagesByProfile,
      }),
    },
  ),
);
