import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import type { StateStorage } from "zustand/middleware";
import { z } from "zod";
import { isReviewBaseRef } from "./model";

const STORAGE_KEY = "review-comparison-bases-v1";
const savedSchema = z.strictObject({
  selectedByScope: z.record(z.string(), z.string().refine(isReviewBaseRef).nullable()),
});

interface ReviewBaseState {
  selectedByScope: Record<string, string | null>;
  hydrated: boolean;
  storageError: boolean;
  hydrate: () => Promise<void>;
  select: (scope: string, ref: string | null) => void;
}

/** Storage is device-local and injected. Creating the store performs no I/O. */
export function createReviewBaseStore(storage: StateStorage) {
  let hydration: Promise<boolean> | undefined;
  let diskHydrated = false;
  let editRevision = 0;
  let savedRevision = 0;
  let writing = Promise.resolve();
  const store = create<ReviewBaseState>((set, get) => {
    function loadDisk(): Promise<boolean> {
      if (diskHydrated) return Promise.resolve(true);
      if (hydration) return hydration;
      hydration = (async () => {
        try {
          const raw = await storage.getItem(STORAGE_KEY);
          const saved = raw === null ? { selectedByScope: {} } : savedSchema.parse(JSON.parse(raw));
          // Explicit choices, including reset, win over an older in-flight read.
          diskHydrated = true;
          set({
            selectedByScope: { ...saved.selectedByScope, ...get().selectedByScope },
            hydrated: true,
            ...(editRevision === savedRevision ? { storageError: false } : {}),
          });
          return true;
        } catch {
          // Finished loading is not proof that prior saved scopes are known.
          // Preserve their bytes and allow the next explicit call to retry.
          set({ hydrated: true, storageError: true });
          return false;
        }
      })().finally(() => {
        hydration = undefined;
      });
      return hydration;
    }

    function persist(): Promise<void> {
      // Serialize writes so an older disk write cannot replace a newer choice.
      writing = writing.then(async () => {
        if (!(await loadDisk())) return undefined;
        const revision = editRevision;
        try {
          await storage.setItem(
            STORAGE_KEY,
            JSON.stringify({ selectedByScope: get().selectedByScope }),
          );
          savedRevision = revision;
          set({ storageError: false });
        } catch {
          set({ storageError: true });
        }
        return undefined;
      });
      return writing;
    }

    return {
      selectedByScope: {},
      hydrated: false,
      storageError: false,
      hydrate: async () => {
        const loaded = await loadDisk();
        await writing;
        // A successful explicit retry also saves choices held after a failed read.
        if (loaded && editRevision > savedRevision) await persist();
      },
      select: (scope, ref) => {
        if (!scope || (ref !== null && !isReviewBaseRef(ref))) return;
        editRevision += 1;
        set({ selectedByScope: { ...get().selectedByScope, [scope]: ref } });
        void persist();
      },
    };
  });
  return store;
}

export const useReviewBaseStore = createReviewBaseStore(AsyncStorage);
