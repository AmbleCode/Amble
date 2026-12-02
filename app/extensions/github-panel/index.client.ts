import type { PluginClientContext } from "@getpaseo/plugin/client";

/**
 * Activation marker. The panel implementation ships in the Amble client under
 * git/repository-panel; the client shows that panel only while this plugin is
 * installed and enabled on the selected computer. The plugin contributes nothing
 * else and holds no data, credentials or permissions.
 */
export default function contribute(_client: PluginClientContext) {
  return () => {};
}
