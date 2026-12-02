// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import { DEFAULT_ORCHESTRATE_MODE, type OrchestrateModeId } from "./types";

const OrchestrateModeSchema = z.enum(["local", "cross-host", "remote-agent"]);

const PersistedStateSchema = z.strictObject({
  lastMode: OrchestrateModeSchema.catch(DEFAULT_ORCHESTRATE_MODE),
});

type PersistedState = z.infer<typeof PersistedStateSchema>;

interface OrchestrateModeState extends PersistedState {
  /**
   * Never persisted. A mode chosen before async storage finishes loading is the
   * newer intent, and a single value cannot be distinguished from the default
   * without it.
   */
  chosenInSession: boolean;
  /** False until the stored value has been read, so a late value cannot replace a live choice. */
  hydrated: boolean;
  setLastMode: (mode: OrchestrateModeId) => void;
}

export function normalizeOrchestrateMode(value: unknown): OrchestrateModeId {
  const parsed = OrchestrateModeSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_ORCHESTRATE_MODE;
}

/**
 * Remembers the last chosen mode on this client only. It stores one mode id: no
 * task text, model names, host ids or run state, so a stale value costs nothing
 * but the choice, and the schema normalizes or drops it.
 */
export function createOrchestrateModeStore(storage: StateStorage) {
  // `onRehydrateStorage` only receives the state, so the setter is captured here.
  let markHydrated: (() => void) | null = null;
  return create<OrchestrateModeState>()(
    persist(
      (set) => {
        markHydrated = () => set({ hydrated: true });
        return {
          lastMode: DEFAULT_ORCHESTRATE_MODE,
          chosenInSession: false,
          hydrated: false,
          setLastMode: (mode) =>
            set({ lastMode: normalizeOrchestrateMode(mode), chosenInSession: true }),
        };
      },
      {
        name: "amble-orchestrate-mode-v1",
        version: 1,
        storage: createValidatedPersistStorage(storage, PersistedStateSchema),
        partialize: ({ lastMode }): PersistedState => ({ lastMode }),
        merge: (saved, current) => {
          // A mode chosen before async storage finishes loading wins, matching
          // the task-mode selection store: the newest intent is the live one.
          if (current.chosenInSession) return current;
          const parsed = PersistedStateSchema.safeParse(saved);
          if (!parsed.success) return current;
          return { ...current, lastMode: normalizeOrchestrateMode(parsed.data.lastMode) };
        },
        onRehydrateStorage: () => () => markHydrated?.(),
      },
    ),
  );
}
