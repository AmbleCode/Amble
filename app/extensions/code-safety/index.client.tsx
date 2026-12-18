import type { PluginClientContext } from "@getpaseo/plugin/client";

/**
 * Activation marker. Code Safety's checks and warnings run on the host in index.server.ts;
 * the plugin contributes no client UI and holds no client data, credentials or permissions.
 */
export default function contribute(_client: PluginClientContext) {
  return () => {};
}
