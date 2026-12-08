import { useCallback, useEffect, useMemo } from "react";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { modelVisibilityScope, useModelVisibilityStore } from "@/stores/model-visibility-store";

/**
 * Hidden models live in the host's config (`providers[id].hiddenModels`), so every client of that
 * host shows the same picker. The local store mirrors the last config seen so pickers that read it
 * outside React (the schedule form) still have a list while the config reloads.
 */
export function useSyncHostHiddenModels(serverId: string | null): void {
  const { config } = useDaemonConfig(serverId, ["providers"]);
  const sync = useModelVisibilityStore((state) => state.syncHostHiddenModels);
  const providers = config?.providers;
  useEffect(() => {
    if (!serverId || !providers) return;
    const hidden: Record<string, string[]> = {};
    for (const [provider, override] of Object.entries(providers)) {
      const ids = (override as { hiddenModels?: string[] } | undefined)?.hiddenModels;
      if (ids && ids.length > 0) hidden[provider] = ids;
    }
    sync(serverId, hidden);
  }, [providers, serverId, sync]);
}

/** Hide or show one model on the host, updating this client at once. */
export function useSetHostModelVisible(serverId: string, provider: string) {
  const { config, patchConfig } = useDaemonConfig(serverId, ["providers"]);
  const setLocal = useModelVisibilityStore((state) => state.setModelVisible);
  const current = useMemo(
    () =>
      (config?.providers?.[provider] as { hiddenModels?: string[] } | undefined)?.hiddenModels ??
      [],
    [config, provider],
  );
  return useCallback(
    (modelId: string, visible: boolean) => {
      const next = visible
        ? current.filter((id) => id !== modelId)
        : [...new Set([...current, modelId])];
      setLocal(modelVisibilityScope(serverId, provider), modelId, visible);
      void patchConfig({ providers: { [provider]: { hiddenModels: next } } });
    },
    [current, patchConfig, provider, serverId, setLocal],
  );
}
