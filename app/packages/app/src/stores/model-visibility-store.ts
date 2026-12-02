import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

const MODEL_VISIBILITY_STORAGE_KEY = "model-visibility";
const MODEL_VISIBILITY_STORE_VERSION = 1;

const ModelVisibilityPersistedStateSchema = z.strictObject({
  hiddenByScope: z.record(z.string(), z.array(z.string())),
});

type ModelVisibilityPersistedState = z.infer<typeof ModelVisibilityPersistedStateSchema>;

interface ModelVisibilityState {
  /** Model IDs hidden from the model picker, keyed by `serverId` and provider. */
  hiddenByScope: Record<string, string[]>;
  setModelVisible: (scope: string, modelId: string, visible: boolean) => void;
  /** Replace one computer's lists with what that computer's config says. */
  syncHostHiddenModels: (serverId: string, hiddenByProvider: Record<string, string[]>) => void;
}

/** A provider's hidden-model list is scoped to one computer and one provider. */
export function modelVisibilityScope(serverId: string, provider: string): string {
  return `${serverId}\u0000${provider}`;
}

export function hiddenModelsForScope(
  hiddenByScope: Record<string, string[]>,
  serverId: string,
  provider: string,
): readonly string[] {
  return hiddenByScope[modelVisibilityScope(serverId, provider)] ?? [];
}

export function isModelHidden(
  hiddenByScope: Record<string, string[]>,
  serverId: string,
  provider: string,
  modelId: string,
): boolean {
  return hiddenModelsForScope(hiddenByScope, serverId, provider).includes(modelId);
}

export const useModelVisibilityStore = create<ModelVisibilityState>()(
  persist(
    (set) => ({
      hiddenByScope: {},
      syncHostHiddenModels: (serverId, hiddenByProvider) =>
        set((state) => {
          const prefix = `${serverId}\u0000`;
          const next: Record<string, string[]> = {};
          for (const [scope, ids] of Object.entries(state.hiddenByScope)) {
            if (!scope.startsWith(prefix)) next[scope] = ids;
          }
          for (const [provider, ids] of Object.entries(hiddenByProvider)) {
            if (ids.length > 0) next[modelVisibilityScope(serverId, provider)] = ids;
          }
          const same =
            Object.keys(next).length === Object.keys(state.hiddenByScope).length &&
            Object.entries(next).every(
              ([scope, ids]) =>
                state.hiddenByScope[scope]?.length === ids.length &&
                ids.every((id, i) => state.hiddenByScope[scope]?.[i] === id),
            );
          return same ? state : { hiddenByScope: next };
        }),
      setModelVisible: (scope, modelId, visible) =>
        set((state) => {
          const current = state.hiddenByScope[scope] ?? [];
          if (visible) {
            if (!current.includes(modelId)) return state;
            const next = current.filter((id) => id !== modelId);
            const hiddenByScope = { ...state.hiddenByScope };
            if (next.length > 0) hiddenByScope[scope] = next;
            else delete hiddenByScope[scope];
            return { hiddenByScope };
          }
          if (current.includes(modelId)) return state;
          return {
            hiddenByScope: { ...state.hiddenByScope, [scope]: [...current, modelId] },
          };
        }),
    }),
    {
      name: MODEL_VISIBILITY_STORAGE_KEY,
      version: MODEL_VISIBILITY_STORE_VERSION,
      storage: createValidatedPersistStorage(AsyncStorage, ModelVisibilityPersistedStateSchema),
      partialize: (state) => ({ hiddenByScope: state.hiddenByScope }),
      migrate: migrateModelVisibilityState,
    },
  ),
);

export function migrateModelVisibilityState(persisted: unknown): ModelVisibilityPersistedState {
  const result = ModelVisibilityPersistedStateSchema.safeParse(persisted);
  return result.success ? result.data : { hiddenByScope: {} };
}
