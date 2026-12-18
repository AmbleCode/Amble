import { useCallback, useState } from "react";
import { useDirectoryInstallation } from "@/features/plugin-inventory/plugin-directory";
import { useInstalledExtensions } from "@/features/plugin-inventory/extensions";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { isNative } from "@/constants/platform";
import { resolveGithubPanelAvailability } from "./plugin-gate";
import {
  GITHUB_PANEL_ENTRIES,
  GITHUB_PANEL_INSTALL_ENTRY,
  resolveGithubPluginAction,
  type GithubPluginAction,
} from "./plugin-action";

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Install or enable the GitHub plugin through the existing plugin installation owners. */
export function useGithubPluginAction(serverId: string): {
  action: GithubPluginAction;
  run(): void;
  error: string | null;
} {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "pluginManagement");
  // COMPAT(pluginSourceInstallation): same gate as Settings > Plugins; remove with it.
  const sourceSupported = useHostFeature(serverId, "pluginSourceInstallation");
  const { config } = useDaemonConfig(serverId);
  const { state, refresh } = useInstalledExtensions(serverId);
  const [enabling, setEnabling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plugins = state.kind === "ready" ? [...state.plugins.values()] : undefined;
  const directory = useDirectoryInstallation({
    serverId,
    client,
    connected,
    supported,
    sourceSupported,
    config,
    plugins,
    entries: GITHUB_PANEL_ENTRIES,
    busy: enabling,
    onStart: () => setError(null),
    onInstalled: async () => refresh(),
    onError: (cause) => setError(message(cause)),
  });
  const action = resolveGithubPluginAction({
    availability: resolveGithubPanelAvailability(state),
    installUnavailable: isNative
      ? "Install plugins from Amble on desktop or web."
      : (directory.unavailable ?? null),
    connected,
    busy: directory.busy,
  });
  const run = useCallback(() => {
    if (action.kind === "none" || action.disabledReason || directory.busy) return;
    if (action.kind === "install") {
      directory.install(GITHUB_PANEL_INSTALL_ENTRY);
      return;
    }
    if (!client) return;
    setError(null);
    setEnabling(true);
    client
      .enablePlugin(GITHUB_PANEL_INSTALL_ENTRY.id)
      .then(() => refresh())
      .catch((cause: unknown) => setError(message(cause)))
      .finally(() => setEnabling(false));
  }, [action, client, directory, refresh]);
  return { action, run, error };
}
