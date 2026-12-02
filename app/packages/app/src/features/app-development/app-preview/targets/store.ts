import AsyncStorage from "@/storage/legacy-key-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import { PreviewSetSchema, type PreviewSet } from "./model";

const ProjectSetsSchema = z.strictObject({
  selectedSetId: z.string(),
  sets: z.array(PreviewSetSchema).max(12),
});
const StateSchema = z.strictObject({ byProject: z.record(z.string(), ProjectSetsSchema) });
type ProjectSets = z.infer<typeof ProjectSetsSchema>;
interface State {
  byProject: Record<string, ProjectSets>;
  save(key: string, value: PreviewSet): void;
  select(key: string, id: string): void;
  remove(key: string, id: string): void;
}

/** Local display preferences only. Commands, URLs and credentials stay with their existing owners. */
export const usePreviewSets = create<State>()(
  persist(
    (set) => ({
      byProject: {},
      save: (key, value) => {
        const saved = PreviewSetSchema.parse(value);
        set((state) => {
          const previous = state.byProject[key]?.sets ?? [];
          const sets = previous.some((entry) => entry.id === saved.id)
            ? previous.map((entry) => (entry.id === saved.id ? saved : entry))
            : [...previous, saved];
          const project = ProjectSetsSchema.parse({ sets, selectedSetId: saved.id });
          return { byProject: { ...state.byProject, [key]: project } };
        });
      },
      select: (key, id) =>
        set((state) => {
          const previous = state.byProject[key];
          if (!previous?.sets.some((entry) => entry.id === id)) return state;
          return { byProject: { ...state.byProject, [key]: { ...previous, selectedSetId: id } } };
        }),
      remove: (key, id) =>
        set((state) => {
          const previous = state.byProject[key];
          if (!previous) return state;
          const sets = previous.sets.filter((entry) => entry.id !== id);
          return {
            byProject: {
              ...state.byProject,
              [key]: {
                sets,
                selectedSetId:
                  previous.selectedSetId === id ? (sets[0]?.id ?? "") : previous.selectedSetId,
              },
            },
          };
        }),
    }),
    {
      name: "amble-preview-sets-v1",
      storage: createValidatedPersistStorage(AsyncStorage, StateSchema),
      partialize: ({ byProject }) => ({ byProject }),
      merge: (persisted, current) => {
        const parsed = StateSchema.safeParse(persisted);
        return parsed.success ? { ...current, ...parsed.data } : current;
      },
    },
  ),
);
