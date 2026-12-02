import AsyncStorage from "@/storage/legacy-key-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
const preference = z.object({
  preferred: z.string().max(256).optional(),
  dismissed: z.string().max(256).optional(),
});
const schema = z.object({ byProject: z.record(z.string(), preference) });
interface Preferences {
  byProject: Record<string, z.infer<typeof preference>>;
  remember(key: string, preferred: string): void;
  dismiss(key: string, dismissed: string): void;
}
export const useProjectToolPreferences = create<Preferences>()(
  persist(
    (set) => ({
      byProject: {},
      remember: (key, preferred) =>
        set((state) => ({
          byProject: { ...state.byProject, [key]: { preferred } },
        })),
      dismiss: (key, dismissed) =>
        set((state) => ({
          byProject: { ...state.byProject, [key]: { ...state.byProject[key], dismissed } },
        })),
    }),
    {
      name: "amble-project-tools-v1",
      storage: createValidatedPersistStorage(AsyncStorage, schema),
      partialize: ({ byProject }) => ({ byProject }),
      merge: (persisted, current) => {
        const parsed = schema.safeParse(persisted);
        return parsed.success ? { ...current, ...parsed.data } : current;
      },
    },
  ),
);
