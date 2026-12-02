import AsyncStorage from "@/storage/legacy-key-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import { previewProjectKey } from "../targets/model";

const DefaultScriptSchema = z.strictObject({ scriptName: z.string().trim().min(1).max(256) });
const StateSchema = z.strictObject({
  byProject: z.record(z.string(), DefaultScriptSchema),
});
type DefaultScript = z.infer<typeof DefaultScriptSchema>;
interface State {
  byProject: Record<string, DefaultScript>;
  set(key: string, scriptName: string): void;
  clear(key: string): void;
}

/**
 * The script Amble starts first for one project on this device. It is a display
 * preference only: no command, port or credential is stored, and a name that the
 * workspace no longer has falls back to the ordinary selection.
 */
export const usePreviewDefaultScripts = create<State>()(
  persist(
    (set) => ({
      byProject: {},
      set: (key, scriptName) => {
        const saved = DefaultScriptSchema.parse({ scriptName });
        set((state) => ({
          byProject: { ...state.byProject, [key]: { scriptName: saved.scriptName } },
        }));
      },
      clear: (key) =>
        set((state) => {
          if (!state.byProject[key]) return state;
          const byProject = { ...state.byProject };
          delete byProject[key];
          return { byProject };
        }),
    }),
    {
      name: "amble-preview-default-script-v1",
      storage: createValidatedPersistStorage(AsyncStorage, StateSchema),
      partialize: ({ byProject }) => ({ byProject }),
      merge: (persisted, current) => {
        const parsed = StateSchema.safeParse(persisted);
        return parsed.success ? { ...current, ...parsed.data } : current;
      },
    },
  ),
);

/** Saved default for a project on this device; undefined until the store is read. */
export function readPreviewDefaultScript(serverId: string, projectId: string): string | undefined {
  const entry =
    usePreviewDefaultScripts.getState().byProject[previewProjectKey(serverId, projectId)];
  return entry?.scriptName;
}
