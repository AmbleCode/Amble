// COMPAT(amblePluginSdkName): dependency-free alias table, remove @lyre/plugin after 2027-04-20.
// Names a plugin may use to import the SDK. @getpaseo/plugin is the name Amble-owned code
// imports; @amble/plugin is the Amble name; @lyre/plugin is the previous Amble name and keeps
// loading existing plugins. All three are one package, so hosts map them to one canonical name.
export const CANONICAL_PLUGIN_SDK_NAME = "@getpaseo/plugin";
export const PLUGIN_SDK_PACKAGE_NAMES = [
  CANONICAL_PLUGIN_SDK_NAME,
  "@amble/plugin",
  // previous Amble SDK name
  "@lyre/plugin",
] as const;

export function canonicalPluginSdkSpecifier(specifier: string): string {
  for (const name of PLUGIN_SDK_PACKAGE_NAMES) {
    if (specifier === name || specifier.startsWith(`${name}/`)) {
      return CANONICAL_PLUGIN_SDK_NAME + specifier.slice(name.length);
    }
  }
  return specifier;
}
