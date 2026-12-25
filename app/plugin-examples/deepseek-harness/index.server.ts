import type { PluginServerContext } from "@amble/plugin/server";
import { runAcpProvider } from "@amble/plugin/server/acp";
import { deepSeekCommand } from "./server/launcher.js";

export default function contribute(server: PluginServerContext) {
  server.registerProvider(
    runAcpProvider({
      id: "deepseek-harness",
      label: "DeepSeek Harness (preview)",
      description: "Optional DeepSeek Harness ACP provider using a user-installed dsh launcher",
      command: deepSeekCommand(process.env.AMBLE_DSH_ENTRYPOINT, process.execPath),
    }),
  );
  return () => {};
}
