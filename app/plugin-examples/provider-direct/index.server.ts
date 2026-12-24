// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PluginServerContext } from "@amble/plugin/server";
import { createDirectExampleProvider } from "./server/provider";

export default function contribute(server: PluginServerContext) {
  server.registerProvider(createDirectExampleProvider());
  return () => {};
}
