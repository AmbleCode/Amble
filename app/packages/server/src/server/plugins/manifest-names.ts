// Plugin manifest file name. Only amble-plugin.json is read; paseo-plugin.json is not (ADR-0453, D2).
export const AMBLE_MANIFEST_FILENAME = "amble-plugin.json";
export const PLUGIN_MANIFEST_FILENAMES = [AMBLE_MANIFEST_FILENAME] as const;

export function isPluginManifestFilename(name: string): boolean {
  return (PLUGIN_MANIFEST_FILENAMES as readonly string[]).includes(name);
}
