import type { DaemonClient } from "../daemon-client.js";

export interface PaseoPluginActions {
  /** Invoke an installed plugin's handler. The host retains daemon.manage and
   * session authorization. Plugins own validation; no activation is performed. */
  invoke(pluginId: string, method: string, input: unknown): Promise<unknown>;
}

export function createPluginActions(
  client: Pick<DaemonClient, "invokePluginRpc">,
): PaseoPluginActions {
  return { invoke: (pluginId, method, input) => client.invokePluginRpc(pluginId, method, input) };
}
