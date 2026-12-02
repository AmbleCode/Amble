import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useMemo } from "react";
import type { OrchestrationModelRef } from "@getpaseo/protocol/messages";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import {
  addCrossHostTargetModel,
  normalizeCrossHostTargets,
  removeCrossHostTargetModel,
  setCrossHostTargetModels,
  toggleCrossHostTarget,
} from "./plan";
import { CrossHostTargetSchema, type CrossHostTarget } from "./types";

const CROSS_HOST_ORCHESTRATION_STORAGE_KEY = "cross-host-orchestration";
const CROSS_HOST_ORCHESTRATION_STORE_VERSION = 1;

const PersistedStateSchema = z.strictObject({
  byPrimaryHost: z.record(z.string(), z.array(CrossHostTargetSchema)),
  /** Chosen orchestrator host per orchestrating host; defaults to the primary. */
  orchestratorHostByPrimaryHost: z.record(z.string(), z.string()).optional(),
});
type PersistedState = z.infer<typeof PersistedStateSchema>;

interface CrossHostOrchestrationState {
  /** Delegation targets per orchestrating host (`serverId`). */
  byPrimaryHost: Record<string, CrossHostTarget[]>;
  /** Which connected host plans a run, keyed by the orchestrating host. */
  orchestratorHostByPrimaryHost: Record<string, string>;
  setTargets(primaryServerId: string, targets: CrossHostTarget[]): void;
  setOrchestratorHost(primaryServerId: string, hostServerId: string): void;
  clearPrimaryHost(primaryServerId: string): void;
}

export const useCrossHostOrchestrationStore = create<CrossHostOrchestrationState>()(
  persist(
    (set) => ({
      byPrimaryHost: {},
      orchestratorHostByPrimaryHost: {},
      setTargets: (primaryServerId, targets) =>
        set((state) => ({
          byPrimaryHost: {
            ...state.byPrimaryHost,
            [primaryServerId]: normalizeCrossHostTargets(targets),
          },
        })),
      setOrchestratorHost: (primaryServerId, hostServerId) =>
        set((state) => {
          const trimmed = hostServerId.trim();
          if (!trimmed) return state;
          return {
            orchestratorHostByPrimaryHost: {
              ...state.orchestratorHostByPrimaryHost,
              [primaryServerId]: trimmed,
            },
          };
        }),
      clearPrimaryHost: (primaryServerId) =>
        set((state) => {
          const nextTargets = { ...state.byPrimaryHost };
          const nextOrchestrator = { ...state.orchestratorHostByPrimaryHost };
          delete nextTargets[primaryServerId];
          delete nextOrchestrator[primaryServerId];
          return {
            byPrimaryHost: nextTargets,
            orchestratorHostByPrimaryHost: nextOrchestrator,
          };
        }),
    }),
    {
      name: CROSS_HOST_ORCHESTRATION_STORAGE_KEY,
      version: CROSS_HOST_ORCHESTRATION_STORE_VERSION,
      storage: createValidatedPersistStorage(AsyncStorage, PersistedStateSchema),
      partialize: (state): PersistedState => ({
        byPrimaryHost: state.byPrimaryHost,
        orchestratorHostByPrimaryHost: state.orchestratorHostByPrimaryHost,
      }),
    },
  ),
);

export interface CrossHostOrchestrationSelection {
  targets: CrossHostTarget[];
  orchestratorHost: string;
  toggleHost(serverId: string): void;
  setModels(serverId: string, models: readonly OrchestrationModelRef[]): void;
  addModel(serverId: string, ref: OrchestrationModelRef): void;
  removeModel(serverId: string, ref: OrchestrationModelRef): void;
  setOrchestratorHost(serverId: string): void;
  /** Persist a whole draft selection at once (the compose sheet's Save). */
  setTargets(targets: readonly CrossHostTarget[]): void;
}

const EMPTY_TARGETS: CrossHostTarget[] = [];

/**
 * Client-local delegation selection for one orchestrating host. It is a
 * preference, not authority: the host still authorizes every agent it runs.
 * A null `primaryServerId` yields an inert selection.
 */
export function useCrossHostOrchestration(
  primaryServerId: string | null,
): CrossHostOrchestrationSelection {
  const targets = useCrossHostOrchestrationStore((state) =>
    primaryServerId ? (state.byPrimaryHost[primaryServerId] ?? EMPTY_TARGETS) : EMPTY_TARGETS,
  );
  const storedOrchestratorHost = useCrossHostOrchestrationStore((state) =>
    primaryServerId ? state.orchestratorHostByPrimaryHost[primaryServerId] : undefined,
  );
  const setStoredTargets = useCrossHostOrchestrationStore((state) => state.setTargets);
  const setStoredOrchestratorHost = useCrossHostOrchestrationStore(
    (state) => state.setOrchestratorHost,
  );

  const apply = useCallback(
    (next: (current: readonly CrossHostTarget[]) => CrossHostTarget[]) => {
      if (!primaryServerId) return;
      const current =
        useCrossHostOrchestrationStore.getState().byPrimaryHost[primaryServerId] ?? [];
      setStoredTargets(primaryServerId, next(current));
    },
    [primaryServerId, setStoredTargets],
  );

  const toggleHost = useCallback(
    (serverId: string) => apply((current) => toggleCrossHostTarget(current, serverId)),
    [apply],
  );
  const setModels = useCallback(
    (serverId: string, models: readonly OrchestrationModelRef[]) =>
      apply((current) => setCrossHostTargetModels(current, serverId, models)),
    [apply],
  );
  const addModel = useCallback(
    (serverId: string, ref: OrchestrationModelRef) =>
      apply((current) => addCrossHostTargetModel(current, serverId, ref)),
    [apply],
  );
  const removeModel = useCallback(
    (serverId: string, ref: OrchestrationModelRef) =>
      apply((current) => removeCrossHostTargetModel(current, serverId, ref)),
    [apply],
  );
  const setOrchestratorHost = useCallback(
    (serverId: string) => {
      if (!primaryServerId) return;
      setStoredOrchestratorHost(primaryServerId, serverId);
    },
    [primaryServerId, setStoredOrchestratorHost],
  );
  const setTargets = useCallback(
    (next: readonly CrossHostTarget[]) => {
      if (!primaryServerId) return;
      setStoredTargets(primaryServerId, normalizeCrossHostTargets(next));
    },
    [primaryServerId, setStoredTargets],
  );

  return useMemo(
    () => ({
      targets,
      orchestratorHost: storedOrchestratorHost ?? primaryServerId ?? "",
      toggleHost,
      setModels,
      addModel,
      removeModel,
      setOrchestratorHost,
      setTargets,
    }),
    [
      targets,
      storedOrchestratorHost,
      primaryServerId,
      toggleHost,
      setModels,
      addModel,
      removeModel,
      setOrchestratorHost,
      setTargets,
    ],
  );
}
