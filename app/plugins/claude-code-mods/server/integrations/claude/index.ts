import type { RpcInput, RpcOutput } from "@amble/plugin";
import { z } from "zod";
import {
  MINIMUM_CLAUDE_VERSION,
  PluginItem,
  listPlugins,
  managePlugin,
  isUserInstallation,
} from "../../../shared/contracts.js";

export interface ClaudeLaunch {
  command: string;
  args: string[];
  env: NodeJS.ProcessEnv;
}
export interface CommandResult {
  code: number;
  stdout: string;
}
export type RunClaude = (launch: ClaudeLaunch, args: string[]) => Promise<CommandResult>;
export { createRunner } from "./runner.js";

export function versionSupportsMods(version: string): boolean {
  const parts = version.split(".").map(Number);
  const minimum = MINIMUM_CLAUDE_VERSION.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (parts[i]! > minimum[i]!) return true;
    if (parts[i]! < minimum[i]!) return false;
  }
  return true;
}

export function createClaudeManager(run: RunClaude) {
  async function version(launch: ClaudeLaunch) {
    const result = await run(launch, ["--version"]);
    const value = result.stdout.trim().match(/^(\d+\.\d+\.\d+)(?:\s|$)/)?.[1];
    if (result.code !== 0 || !value)
      throw new Error(
        "CLAUDE_MODS_VERSION: Could not read the Claude Code version. Check Agent software on this computer.",
      );
    return value;
  }
  async function requireCompatible(launch: ClaudeLaunch) {
    if (!versionSupportsMods(await version(launch)))
      throw new Error(
        `CLAUDE_MODS_UPDATE_REQUIRED: Claude Code ${MINIMUM_CLAUDE_VERSION} or later is required.`,
      );
  }
  async function installed(launch: ClaudeLaunch) {
    const result = await run(launch, ["plugin", "list", "--json"]);
    if (result.code !== 0)
      throw new Error(
        "CLAUDE_MODS_LIST_FAILED: Could not list Claude plugins. Check Claude Code on this computer and refresh.",
      );
    try {
      // Deliberately project out install paths, MCP credentials and vendor diagnostics.
      return z.array(PluginItem).max(1000).parse(JSON.parse(result.stdout));
    } catch {
      throw new Error(
        "CLAUDE_MODS_INVALID_RESPONSE: Claude Code returned an unsupported plugin list.",
      );
    }
  }
  return {
    async list(launch: ClaudeLaunch): Promise<RpcOutput<typeof listPlugins>> {
      const current = await version(launch);
      if (!versionSupportsMods(current))
        return { version: current, compatible: false, plugins: [] };
      return { version: current, compatible: true, plugins: await installed(launch) };
    },
    async manage(launch: ClaudeLaunch, input: RpcInput<typeof managePlugin>) {
      await requireCompatible(launch);
      // Mutations target only user-owned installations; project and managed settings remain untouched.
      if (
        input.action !== "install" &&
        !(await installed(launch)).some(
          (plugin) => plugin.id === input.id && isUserInstallation(plugin),
        )
      ) {
        throw new Error(
          "CLAUDE_MODS_SCOPE_DENIED: Manage this plugin in its owning Claude project or organization.",
        );
      }
      const result = await run(launch, [
        "plugin",
        input.action,
        input.id,
        "--scope",
        "user",
        ...(input.action === "uninstall" ? ["--keep-data"] : []),
        "--json",
      ]);
      try {
        const response = z
          .object({ outcome: z.enum(["ok", "failed"]), shownCommand: z.unknown().optional() })
          .parse(JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1)!));
        if (response.shownCommand)
          throw new Error(
            "CLAUDE_MODS_COMMAND_REVIEW_REQUIRED: This plugin requires an install command. Review and install it in your Claude Code terminal, then refresh here.",
          );
        if (result.code === 0 && response.outcome === "ok") return { changed: true as const };
      } catch (error) {
        if (
          error instanceof Error &&
          error.message.startsWith("CLAUDE_MODS_COMMAND_REVIEW_REQUIRED:")
        )
          throw error;
      }
      throw new Error(
        "CLAUDE_MODS_CHANGE_FAILED: Claude Code did not confirm the change. Check its terminal plugin manager and refresh before retrying.",
      );
    },
    async addMarketplace(launch: ClaudeLaunch, source: string) {
      await requireCompatible(launch);
      const result = await run(launch, ["plugin", "marketplace", "add", source, "--scope", "user"]);
      if (result.code !== 0)
        throw new Error(
          "CLAUDE_MODS_MARKETPLACE_FAILED: Claude Code could not add this marketplace. Check the source and its access on this computer.",
        );
      return { added: true as const };
    },
  };
}
