import type { PluginServerContext } from "@amble/plugin/server";
import { registerMlflow } from "./server/service";

export default function contribute(server: PluginServerContext) {
  return registerMlflow(server);
}
