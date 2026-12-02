export { ExtensionsSection, type ManagedAddons } from "./section";
export { VscodiumRemoteView } from "./vscodium-remote-view";
export { resolveInstalledStatus, type HostPluginsState } from "./installed-state";
export { useInstalledExtensions } from "./use-installed-extensions";
export {
  isVscodiumIdeInstalled,
  refreshVscodiumIdeAvailability,
  useVscodiumIdeInstalled,
} from "./vscodium-availability";
export { isIdeEditablePath, shouldOpenWorkspaceFileInIde } from "./vscodium-routing";
export {
  isVscodiumPluginEnabled,
  useVscodiumPluginEnabled,
  useVscodiumSurfaceAvailable,
  VSCODIUM_PLUGIN_ID,
} from "./vscodium-plugin-gate";
