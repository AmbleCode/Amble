// Names a plugin may use to import the SDK. @amble/plugin is the only name; hosts map every
// specifier onto it.
export const CANONICAL_PLUGIN_SDK_NAME = "@amble/plugin";
export const PLUGIN_SDK_PACKAGE_NAMES = [CANONICAL_PLUGIN_SDK_NAME] as const;

export function canonicalPluginSdkSpecifier(specifier: string): string {
  for (const name of PLUGIN_SDK_PACKAGE_NAMES) {
    if (specifier === name || specifier.startsWith(`${name}/`)) {
      return CANONICAL_PLUGIN_SDK_NAME + specifier.slice(name.length);
    }
  }
  return specifier;
}
