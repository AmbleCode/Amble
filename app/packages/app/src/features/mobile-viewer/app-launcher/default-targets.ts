import AsyncStorage from "@/storage/legacy-key-storage";
import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

/** A client preference. Every open still checks the selected host's live authority. */
const AppTargetSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("project-preview") }),
  z.strictObject({ kind: z.literal("native-preview") }),
  z.strictObject({ kind: z.literal("desktop"), screenId: z.string().min(1).max(200).optional() }),
  z.strictObject({ kind: z.literal("host-app"), sourceId: z.string().min(1).max(200) }),
]);

export type AppTargetPreference = z.infer<typeof AppTargetSchema>;
const PreferencesSchema = z.strictObject({
  byHost: z
    .record(z.string().min(1).max(200), AppTargetSchema)
    .refine((value) => Object.keys(value).length <= 64),
});

interface AppTargetPreferences {
  byHost: Record<string, AppTargetPreference>;
  select(serverId: string, target: AppTargetPreference): void;
  clear(serverId: string): void;
}

export function createAppTargetPreferences(storage: StateStorage) {
  return create<AppTargetPreferences>()(
    persist(
      (set) => ({
        byHost: {},
        select: (serverId, target) => {
          const key = z.string().min(1).max(200).parse(serverId.trim());
          const parsed = AppTargetSchema.parse(target);
          set((state) => ({
            byHost: PreferencesSchema.shape.byHost.parse({
              ...Object.fromEntries(
                Object.entries(state.byHost)
                  .filter(([id]) => id !== key)
                  .slice(-63),
              ),
              [key]: parsed,
            }),
          }));
        },
        clear: (serverId) => {
          set((state) => {
            const byHost = { ...state.byHost };
            delete byHost[serverId.trim()];
            return { byHost };
          });
        },
      }),
      {
        name: "amble-app-default-targets-v1",
        storage: createValidatedPersistStorage(storage, PreferencesSchema),
        partialize: ({ byHost }) => ({ byHost }),
        merge: (saved, current) => {
          const parsed = PreferencesSchema.safeParse(saved);
          return parsed.success ? { ...current, ...parsed.data } : current;
        },
      },
    ),
  );
}

export const useAppTargetPreferences = createAppTargetPreferences(AsyncStorage);
const subscribeHydration = (notify: () => void) => {
  const start = useAppTargetPreferences.persist.onHydrate(notify);
  const finish = useAppTargetPreferences.persist.onFinishHydration(notify);
  return () => {
    start();
    finish();
  };
};
export function useAppTargetPreferencesReady() {
  return useSyncExternalStore(
    subscribeHydration,
    useAppTargetPreferences.persist.hasHydrated,
    () => false,
  );
}
