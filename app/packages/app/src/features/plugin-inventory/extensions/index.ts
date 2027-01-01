export { VscodiumRemoteView } from "./vscodium-remote-view";
export { VscodiumInstall } from "./vscodium-install";
export { VscodiumRemove } from "./vscodium-remove";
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
export { builtExtensions, type BuiltExtension } from "./built-catalog";
export type { ExtensionDownloads, ReleasedExtension } from "./release-downloads";
export { mergeAddonCatalog, mergeAddonDownloads } from "./public-addons";
export { usePublicAddons } from "./use-public-addons";
export { useReleaseDownloads } from "./use-release-downloads";
export { installCompanionApp } from "./companion-app";
