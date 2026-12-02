import AsyncStorage from "@/storage/legacy-key-storage";
import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import {
  DEFAULT_DESKTOP_QUALITY,
  DesktopQualityPreferenceSchema,
  type DesktopQualityPreference,
} from "./model";
import {
  DEFAULT_DESKTOP_VIEWING,
  DesktopViewingPreferenceSchema,
  type DesktopViewingPreference,
} from "./viewing-model";

const StateSchema = z.strictObject({
  byHost: z.record(z.string().min(1).max(200), DesktopQualityPreferenceSchema),
  viewingByHost: z.record(z.string().min(1).max(200), DesktopViewingPreferenceSchema).default({}),
});
interface QualityState {
  byHost: Record<string, DesktopQualityPreference>;
  viewingByHost: Record<string, DesktopViewingPreference>;
  /** Automatic fallbacks for this app run only. A restart measures again. */
  fallbackByHost: Record<string, DesktopQualityPreference>;
  update(hostId: string, change: Partial<DesktopQualityPreference>): void;
  fallBack(hostId: string, preference: DesktopQualityPreference): void;
  updateViewing(hostId: string, change: Partial<DesktopViewingPreference>): void;
}

/** Preferences only: no source grants, session descriptors, ICE credentials or join tokens. */
export function createDesktopQualityPreferences(storage: StateStorage) {
  const validatedStorage = createValidatedPersistStorage(storage, StateSchema);
  return create<QualityState>()(
    persist(
      (set) => ({
        byHost: {},
        viewingByHost: {},
        fallbackByHost: {},
        update: (hostId, change) =>
          set((state) => {
            z.string().min(1).max(200).parse(hostId);
            const saved = DesktopQualityPreferenceSchema.parse({
              ...(state.byHost[hostId] ?? state.fallbackByHost[hostId] ?? DEFAULT_DESKTOP_QUALITY),
              ...change,
            });
            const { [hostId]: _replaced, ...fallbackByHost } = state.fallbackByHost;
            return { byHost: { ...state.byHost, [hostId]: saved }, fallbackByHost };
          }),
        fallBack: (hostId, preference) =>
          set((state) => {
            z.string().min(1).max(200).parse(hostId);
            const fallback = DesktopQualityPreferenceSchema.parse(preference);
            // Dropping the first-use checkpoint lets a later run try full quality.
            const { [hostId]: _checkpoint, ...byHost } = state.byHost;
            return { byHost, fallbackByHost: { ...state.fallbackByHost, [hostId]: fallback } };
          }),
        updateViewing: (hostId, change) =>
          set((state) => {
            z.string().min(1).max(200).parse(hostId);
            const saved = DesktopViewingPreferenceSchema.parse({
              ...(state.viewingByHost[hostId] ?? DEFAULT_DESKTOP_VIEWING),
              ...change,
            });
            return { viewingByHost: { ...state.viewingByHost, [hostId]: saved } };
          }),
      }),
      {
        name: "amble-desktop-quality-v1",
        storage: {
          ...validatedStorage,
          // A device storage failure must not prevent an explicitly requested local view.
          getItem: async (name) => {
            try {
              return await validatedStorage.getItem(name);
            } catch {
              return null;
            }
          },
        },
        partialize: ({ byHost, viewingByHost }) => ({ byHost, viewingByHost }),
        merge: (saved, current) => {
          const parsed = StateSchema.safeParse(saved);
          return parsed.success ? { ...current, ...parsed.data } : current;
        },
      },
    ),
  );
}
export const useDesktopQualityPreferences = createDesktopQualityPreferences(AsyncStorage);
const subscribeHydration = (notify: () => void) => {
  const start = useDesktopQualityPreferences.persist.onHydrate(notify);
  const finish = useDesktopQualityPreferences.persist.onFinishHydration(notify);
  return () => {
    start();
    finish();
  };
};
export function useDesktopQualityPreferencesReady() {
  return useSyncExternalStore(
    subscribeHydration,
    useDesktopQualityPreferences.persist.hasHydrated,
    () => false,
  );
}
