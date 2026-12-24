// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PluginServerContext } from "@amble/plugin/server";
import { createGooseProvider } from "./server/provider.js";

export default function contribute(server: PluginServerContext) {
  server.registerProvider(createGooseProvider());
  return () => {};
}
