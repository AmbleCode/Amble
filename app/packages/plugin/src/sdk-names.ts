// COMPAT(amblePluginSdkName): dependency-free alias table, remove @amble/plugin after 2027-04-20.
// Names a plugin may use to import the SDK. @amble/plugin is the only current name (the
// @getpaseo/plugin alias was removed in 0.2.9, ADR-0453); @amble/plugin is the previous Amble name
// and keeps loading existing plugins. Both are one package, so hosts map them to one canonical name.
export const CANONICAL_PLUGIN_SDK_NAME = "@amble/plugin";
export const PLUGIN_SDK_PACKAGE_NAMES = [
  CANONICAL_PLUGIN_SDK_NAME,
  // previous Amble SDK name
  "@amble/plugin",
] as const;

export function canonicalPluginSdkSpecifier(specifier: string): string {
  for (const name of PLUGIN_SDK_PACKAGE_NAMES) {
    if (specifier === name || specifier.startsWith(`${name}/`)) {
      return CANONICAL_PLUGIN_SDK_NAME + specifier.slice(name.length);
    }
  }
  return specifier;
}
