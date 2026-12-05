// Plugin manifest file names. Amble packages use amble-plugin.json; paseo-plugin.json is still
// read because first-party extensions and third-party plugins already ship it.
//
// COMPAT(pluginManifestName): added 2026-11-17, remove the paseo-plugin.json fallback after 2027-06-30.
export const AMBLE_MANIFEST_FILENAME = "amble-plugin.json";
export const LEGACY_MANIFEST_FILENAME = "paseo-plugin.json";
export const PLUGIN_MANIFEST_FILENAMES = [
  AMBLE_MANIFEST_FILENAME,
  LEGACY_MANIFEST_FILENAME,
] as const;

export function isPluginManifestFilename(name: string): boolean {
  return (PLUGIN_MANIFEST_FILENAMES as readonly string[]).includes(name);
}
