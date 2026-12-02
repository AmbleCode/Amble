import type { PluginClientContext } from "@getpaseo/plugin/client";

/**
 * Activation marker. The VSCodium panel and its desktop bridge already ship in the Amble client
 * and desktop app; the client shows the surface only while this plugin is installed and enabled
 * on the selected computer. The plugin contributes nothing else and holds no data, credentials or
 * permissions. The existing installed-IDE detection keeps working until the package is published.
 */
export default function contribute(_client: PluginClientContext) {
  return () => {};
}
