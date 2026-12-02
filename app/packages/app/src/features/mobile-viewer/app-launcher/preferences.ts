import AsyncStorage from "@/storage/legacy-key-storage";
import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

const SelectionSchema = z.array(z.string().min(1).max(2048)).max(1024).nullable();
const PreferencesSchema = z.strictObject({ selection: SelectionSchema });
interface Preferences {
  // null follows the available catalog; [] intentionally shows no apps.
  selection: string[] | null;
  showAll(): void;
  choose(keys: readonly string[]): void;
  setIncluded(key: string, included: boolean, availableKeys: readonly string[]): void;
}

export function createLauncherPreferences(storage: StateStorage) {
  return create<Preferences>()(
    persist(
      (set) => ({
        selection: null,
        showAll: () => set({ selection: null }),
        choose: (keys) => set({ selection: SelectionSchema.parse([...new Set(keys)]) }),
        setIncluded: (key, included, availableKeys) =>
          set((state) => {
            const selected = new Set(state.selection ?? availableKeys);
            if (included) selected.add(key);
            else selected.delete(key);
            return { selection: SelectionSchema.parse([...selected]) };
          }),
      }),
      {
        name: "amble-quick-launcher-v1",
        storage: createValidatedPersistStorage(storage, PreferencesSchema),
        partialize: ({ selection }) => ({ selection }),
        merge: (saved, current) => {
          const parsed = PreferencesSchema.safeParse(saved);
          return parsed.success ? { ...current, ...parsed.data } : current;
        },
      },
    ),
  );
}

export const useLauncherPreferences = createLauncherPreferences(AsyncStorage);
const subscribeHydration = (notify: () => void) => {
  const start = useLauncherPreferences.persist.onHydrate(notify);
  const finish = useLauncherPreferences.persist.onFinishHydration(notify);
  return () => {
    start();
    finish();
  };
};
export function useLauncherPreferencesReady() {
  return useSyncExternalStore(
    subscribeHydration,
    useLauncherPreferences.persist.hasHydrated,
    () => false,
  );
}

/** Preferences only filter the already admitted catalog; IDs never create launch targets. */
export function selectLauncherApps<T extends { projectViewKey: string }>(
  apps: readonly T[],
  selection: readonly string[] | null,
): T[] {
  if (selection === null) return [...apps];
  const selected = new Set(selection);
  return apps.filter((app) => selected.has(app.projectViewKey));
}
