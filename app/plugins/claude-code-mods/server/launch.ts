import type { PluginHandlerContext } from "@amble/plugin/server";
import type { ClaudeLaunch } from "./integrations/claude/index.js";
import { z } from "zod";

const Settings = z.object({
  command: z
    .union([
      z.array(z.string().min(1)).min(1),
      z.discriminatedUnion("mode", [
        z.object({ mode: z.literal("default") }),
        z.object({ mode: z.literal("replace"), argv: z.array(z.string().min(1)).min(1) }),
        z.object({ mode: z.literal("append"), args: z.array(z.string()).optional() }),
      ]),
    ])
    .optional(),
  env: z.record(z.string(), z.string()).optional(),
});

export async function resolveLaunch(context: PluginHandlerContext): Promise<ClaudeLaunch> {
  const { config } = await context.paseo.config.get();
  const settings = Settings.parse(config.providers.claude ?? {});
  const saved = settings?.command;
  let command = "claude";
  let args: string[] = [];
  if (Array.isArray(saved)) {
    command = saved[0]!;
    args = saved.slice(1);
  } else if (saved?.mode === "replace") {
    command = saved.argv[0]!;
    args = saved.argv.slice(1);
  } else if (saved?.mode === "append") {
    args = saved.args ?? [];
  }
  const env = { ...process.env, ...settings?.env };
  for (const key of [
    "CLAUDECODE",
    "CLAUDE_CODE_ENTRYPOINT",
    "CLAUDE_CODE_SSE_PORT",
    "CLAUDE_AGENT_SDK_VERSION",
  ])
    delete env[key];
  return { command, args, env };
}
