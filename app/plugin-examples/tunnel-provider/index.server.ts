// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PluginServerContext } from "@amble/plugin/server";
import { createCustomTunnelProvider } from "./server/tunnel";

export default function contribute(server: PluginServerContext) {
  return server.registerTunnelProvider(createCustomTunnelProvider());
}
