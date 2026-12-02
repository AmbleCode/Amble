import { useMemo } from "react";
import {
  resolveInstalledStatus,
  useInstalledExtensions,
  type HostPluginsState,
} from "@/features/plugin-inventory/extensions";
import { useVscodiumIdeInstalled } from "./vscodium-availability";

export const VSCODIUM_PLUGIN_ID = "vscodium-ide";

/**
 * The VSCodium surface is on when its activation plugin is enabled. An unreadable plugin list
 * never counts as enabled. The installed-IDE path is combined by the caller until the package is
 * published and the old detection can be retired.
 */
export function isVscodiumPluginEnabled(host: HostPluginsState): boolean {
  return resolveInstalledStatus(host, VSCODIUM_PLUGIN_ID).kind === "enabled";
}

export function useVscodiumPluginEnabled(serverId: string): boolean {
  const { state } = useInstalledExtensions(serverId);
  return useMemo(() => isVscodiumPluginEnabled(state), [state]);
}

/** Launcher visibility: the plugin, or the existing installed desktop IDE (kept until publish). */
export function useVscodiumSurfaceAvailable(serverId: string): boolean {
  const installed = useVscodiumIdeInstalled();
  const plugin = useVscodiumPluginEnabled(serverId);
  return installed || plugin;
}
