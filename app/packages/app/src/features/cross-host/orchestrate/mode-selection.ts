// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import AsyncStorage from "@/storage/legacy-key-storage";
import { useCallback, useMemo } from "react";
import { createOrchestrateModeStore } from "./mode-store";
import { DEFAULT_ORCHESTRATE_MODE, type OrchestrateModeId } from "./types";

const useOrchestrateModeStore = createOrchestrateModeStore(AsyncStorage);

export function getOrchestrateMode(): OrchestrateModeId {
  return useOrchestrateModeStore.getState().lastMode;
}

export function setOrchestrateMode(mode: OrchestrateModeId): void {
  useOrchestrateModeStore.getState().setLastMode(mode);
}

/**
 * Opens on the remembered mode, or On this computer for a first use.
 *
 * `isHydrated` is false until the stored value has been read. A sheet must not
 * render its mode choice before then: a late value arriving after the person
 * already chose would switch modes underneath them.
 */
export function useOrchestrateMode(): {
  mode: OrchestrateModeId;
  setMode: (mode: OrchestrateModeId) => void;
  isHydrated: boolean;
} {
  const mode = useOrchestrateModeStore((state) => state.lastMode);
  const isHydrated = useOrchestrateModeStore((state) => state.hydrated);
  const setMode = useCallback((next: OrchestrateModeId) => setOrchestrateMode(next), []);
  return useMemo(
    () => ({ mode: mode ?? DEFAULT_ORCHESTRATE_MODE, setMode, isHydrated }),
    [isHydrated, mode, setMode],
  );
}
