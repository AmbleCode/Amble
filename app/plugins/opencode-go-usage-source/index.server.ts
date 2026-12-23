// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { sourceInputSchema } from "./shared/input.js";
import { discover, discoverSession, fetchUsage, identify } from "./server/usage.js";

export default function contribute(server: PluginServerContext) {
  server.registerUsageSource({
    id: "opencode-go",
    label: "OpenCode Go",
    icon: "icon.svg",
    providers: ["opencode"],
    locatorEnvKeys: ["OPENCODE_CONFIG_DIR", "OPENCODE_DB"],
    input: sourceInputSchema,
    discover: (scope) => (scope.kind === "global" ? discover() : discoverSession(scope)),
    identify,
    fetch: fetchUsage,
  });
  return () => {};
}
