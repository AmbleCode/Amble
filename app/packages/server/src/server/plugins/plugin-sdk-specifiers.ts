// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { canonicalPluginSdkSpecifier, PLUGIN_SDK_PACKAGE_NAMES } from "@getpaseo/plugin/sdk-names";

// These entries are supplied by the host and remain external in author bundles.
export const PLUGIN_CLIENT_ONLY_SDK_SPECIFIERS = [
  "@getpaseo/plugin/client",
  "@getpaseo/plugin/client/ui",
  "@getpaseo/plugin/client/terminal-appearance",
  "@getpaseo/plugin/client/chords",
  // COMPAT(pluginReactNativeEntrypoint): added in v0.13.0, remove after 2027-04-20
  "@getpaseo/plugin/client/react-native",
] as const;

const PLUGIN_SERVER_ONLY_SDK_SPECIFIERS = [
  "@getpaseo/plugin/server",
  "@getpaseo/plugin/server/provider",
  "@getpaseo/plugin/server/usage",
  "@getpaseo/plugin/server/acp",
] as const;

const CANONICAL_PLUGIN_SDK_SPECIFIERS = [
  "@getpaseo/plugin",
  ...PLUGIN_SERVER_ONLY_SDK_SPECIFIERS,
  ...PLUGIN_CLIENT_ONLY_SDK_SPECIFIERS,
] as const;

// Every SDK package name a plugin may import, so author bundles keep them all external.
export const PLUGIN_SDK_SPECIFIERS: readonly string[] = PLUGIN_SDK_PACKAGE_NAMES.flatMap((name) =>
  CANONICAL_PLUGIN_SDK_SPECIFIERS.map(
    (specifier) => name + specifier.slice("@getpaseo/plugin".length),
  ),
);

export function isPluginClientOnlySdkSpecifier(name: string): boolean {
  return (PLUGIN_CLIENT_ONLY_SDK_SPECIFIERS as readonly string[]).includes(
    canonicalPluginSdkSpecifier(name),
  );
}

export function isPluginServerOnlySdkSpecifier(name: string): boolean {
  return (PLUGIN_SERVER_ONLY_SDK_SPECIFIERS as readonly string[]).includes(
    canonicalPluginSdkSpecifier(name),
  );
}
