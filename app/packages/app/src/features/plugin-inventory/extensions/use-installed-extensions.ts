import { useMemo } from "react";
import type { PluginListItem } from "@getpaseo/protocol/messages";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import type { HostPluginsState } from "./installed-state";

// Same key and read as Settings > Plugins, so both views share one cache entry.
const pluginQueryKey = (serverId: string) => ["plugins", serverId] as const;

/**
 * Read-only view of the selected computer's installed plugins. A hidden panel
 * issues no request, and a failed or denied read leaves the catalogue usable.
 */
export function useInstalledExtensions(serverId?: string): {
  state: HostPluginsState;
  refresh(): void;
} {
  const id = serverId?.trim() ?? "";
  const visible = usePanelVisible();
  const client = useHostRuntimeClient(id);
  const connected = useHostRuntimeIsConnected(id);
  const supported = useHostFeature(id, "pluginManagement");
  const canRead = Boolean(id) && visible && connected && supported && client !== null;
  const query = useFetchQuery({
    queryKey: pluginQueryKey(id),
    queryFn: async (): Promise<PluginListItem[]> => {
      if (!client) throw new Error("Plugin host is offline");
      return client.listPlugins();
    },
    enabled: canRead,
    dataShape: "list",
    staleTimeMs: 1_000,
  });
  const { data, isError, isFetching, refetch } = query;
  const state = useMemo<HostPluginsState>(() => {
    if (!id) return { kind: "no-host" };
    if (!connected) return { kind: "offline" };
    if (!supported) return { kind: "unsupported" };
    if (data) return { kind: "ready", plugins: new Map(data.map((plugin) => [plugin.id, plugin])) };
    if (isError) return { kind: "unavailable" };
    return { kind: "loading" };
  }, [connected, data, id, isError, supported]);
  const refresh = useMemo(
    () => () => {
      if (canRead && !isFetching) void refetch();
    },
    [canRead, isFetching, refetch],
  );
  return { state, refresh };
}
