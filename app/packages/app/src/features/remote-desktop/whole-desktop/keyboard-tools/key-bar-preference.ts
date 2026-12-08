import AsyncStorage from "@/storage/legacy-key-storage";
import { useCallback, useSyncExternalStore } from "react";
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import { usePointerCapabilities } from "@/hooks/pointer-capabilities";
import { resolveKeyBarEnabled } from "./bar-model";

const HostIdSchema = z.string().min(1).max(200);
const StateSchema = z.strictObject({
  hiddenByHost: z.record(HostIdSchema, z.literal(true)).default({}),
});

interface KeyBarState {
  /** Computers whose docked key bar this device turned off. Absent means the default. */
  hiddenByHost: Record<string, true>;
  setHidden(hostId: string, hidden: boolean): void;
}

/**
 * Whether this device turned the docked key bar off for a computer. It is kept apart from the
 * viewing choices so that existing saved viewing preferences keep their exact shape.
 */
export function createKeyBarPreference(storage: StateStorage) {
  const validatedStorage = createValidatedPersistStorage(storage, StateSchema);
  return create<KeyBarState>()(
    persist(
      (set) => ({
        hiddenByHost: {},
        setHidden: (hostId, hidden) =>
          set((state) => {
            HostIdSchema.parse(hostId);
            const { [hostId]: _removed, ...rest } = state.hiddenByHost;
            return { hiddenByHost: hidden ? { ...rest, [hostId]: true } : rest };
          }),
      }),
      {
        name: "amble-desktop-key-bar-v1",
        storage: {
          ...validatedStorage,
          getItem: async (name) => {
            try {
              return await validatedStorage.getItem(name);
            } catch {
              return null;
            }
          },
        },
        partialize: ({ hiddenByHost }) => ({ hiddenByHost }),
        merge: (saved, current) => {
          const parsed = StateSchema.safeParse(saved);
          return parsed.success ? { ...current, ...parsed.data } : current;
        },
      },
    ),
  );
}
export const useKeyBarPreference = createKeyBarPreference(AsyncStorage);

const subscribeHydration = (notify: () => void) => {
  const start = useKeyBarPreference.persist.onHydrate(notify);
  const finish = useKeyBarPreference.persist.onFinishHydration(notify);
  return () => {
    start();
    finish();
  };
};

/**
 * The docked key bar is on at phone and small-tablet widths and for touch-first devices, unless
 * this device turned it off for the computer. Wide layouts keep the opt-in "Show keyboard
 * tools" choice, as before. Nothing shows until the saved choice has loaded.
 */
export function useDesktopKeyBarChoice(input: {
  hostId: string;
  /** Phone or small-tablet width. */
  compact: boolean;
  /** The existing opt-in for layouts that are neither compact nor touch-first. */
  optIn: boolean;
}) {
  const { touchScreen, finePointer } = usePointerCapabilities();
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    useKeyBarPreference.persist.hasHydrated,
    () => false,
  );
  const hidden = useKeyBarPreference((state) => state.hiddenByHost[input.hostId] === true);
  const bySize = input.compact || (touchScreen && !finePointer);
  const enabled = resolveKeyBarEnabled({ bySize, hidden, optIn: input.optIn }) && hydrated;
  const { hostId } = input;
  const toggleDefault = useCallback(
    () => useKeyBarPreference.getState().setHidden(hostId, !hidden),
    [hostId, hidden],
  );
  return { enabled, byDefault: bySize, toggleDefault };
}
