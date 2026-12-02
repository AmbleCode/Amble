import type { PluginServerContext } from "@getpaseo/plugin/server";
import { runAcpProvider } from "@getpaseo/plugin/server/acp";
import { deepSeekCommand } from "./server/launcher.js";

export default function contribute(server: PluginServerContext) {
  server.registerProvider(
    runAcpProvider({
      id: "deepseek-harness",
      label: "DeepSeek Harness (preview)",
      description: "Optional DeepSeek Harness ACP provider using a user-installed dsh launcher",
      command: deepSeekCommand(process.env.LYRE_DSH_ENTRYPOINT, process.execPath),
    }),
  );
  return () => {};
}
