import AsyncStorage from "@/storage/legacy-key-storage";
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import { DEFAULT_BACKGROUND, normalizeBackground, type Background } from "./background";

// normalizeBackground holds each field to a good value, so one bad value does not drop the rest.
const StateSchema = z.object({
  background: z.unknown().transform((value) => normalizeBackground(value)),
});

interface BackgroundState {
  background: Background;
  /** The last change could not be written to this device. It still shows until the app closes. */
  saveFailed: boolean;
  update(next: Background): void;
}

/** This device's background choice. It is kept on the device and never sent to a computer. */
export function createBackgroundStore(storage: StateStorage) {
  let onSaved: (failed: boolean) => void = () => {};
  const validated = createValidatedPersistStorage<{ background: Background }>(
    storage,
    StateSchema as unknown as z.ZodType<{ background: Background }>,
  );
  const store = create<BackgroundState>()(
    persist(
      (set) => ({
        background: DEFAULT_BACKGROUND,
        saveFailed: false,
        update: (background) => set({ background }),
      }),
      {
        name: "amble-app-background-v1",
        storage: {
          ...validated,
          getItem: async (name) => {
            try {
              return await validated.getItem(name);
            } catch {
              return null;
            }
          },
          setItem: async (name, value) => {
            try {
              await validated.setItem(name, value);
              onSaved(false);
            } catch {
              onSaved(true);
            }
          },
        },
        partialize: ({ background }) => ({ background }),
        merge: (saved, current) => {
          const parsed = StateSchema.safeParse(saved);
          return parsed.success ? { ...current, background: parsed.data.background } : current;
        },
      },
    ),
  );
  onSaved = (failed) => {
    // Only on a change: setState persists again.
    if (store.getState().saveFailed !== failed) store.setState({ saveFailed: failed });
  };
  return store;
}

export const useBackgroundStore = createBackgroundStore(AsyncStorage);
