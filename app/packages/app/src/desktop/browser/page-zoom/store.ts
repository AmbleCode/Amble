import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import AsyncStorage from "@/storage/legacy-key-storage";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import {
  DEFAULT_PAGE_ZOOM,
  nextPageZoom,
  persistablePageZooms,
  type PageZoomAction,
} from "./model";

interface PageZoomState {
  /** Sites that are not at 100%. */
  bySite: Record<string, number>;
  change: (key: string, action: PageZoomAction) => void;
}

const PersistedPageZoomSchema = z.strictObject({
  bySite: z.record(z.string(), z.number().int().min(25).max(500)),
});

export const usePageZoomStore = create<PageZoomState>()(
  persist(
    (set) => ({
      bySite: {},
      change: (key, action) =>
        set((state) => {
          const next = nextPageZoom(state.bySite[key] ?? DEFAULT_PAGE_ZOOM, action);
          const { [key]: _previous, ...others } = state.bySite;
          return { bySite: next === DEFAULT_PAGE_ZOOM ? others : { ...others, [key]: next } };
        }),
    }),
    {
      name: "browser-page-zoom",
      version: 1,
      storage: createValidatedPersistStorage(() => AsyncStorage, PersistedPageZoomSchema),
      partialize: (state) => ({ bySite: persistablePageZooms(state.bySite) }),
    },
  ),
);
