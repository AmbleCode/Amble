import { createRequire } from "node:module";
import { access, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { isAbsolute } from "node:path";
import type { FoundCliTool } from "@getpaseo/protocol/connected-cli-agents";
import { executableExists } from "../../../executable-resolution/executable-resolution.js";

const require = createRequire(import.meta.url);
const which = require("which") as (command: string) => Promise<string>;

/** A small discovery list, not an installation or integration catalog. */
export const KNOWN_CLI_TOOLS = [
  { name: "Claude Code", command: "claude" },
  { name: "Codex", command: "codex" },
  { name: "OpenCode", command: "opencode" },
  { name: "Pi", command: "pi" },
  { name: "Gemini CLI", command: "gemini" },
  { name: "GitHub Copilot CLI", command: "copilot" },
  { name: "Cursor Agent", command: "cursor-agent" },
  { name: "Aider", command: "aider" },
  { name: "Goose", command: "goose" },
  { name: "Amp", command: "amp" },
  { name: "GitHub CLI", command: "gh" },
  { name: "Unity CLI", command: "Unity" },
  { name: "Blender CLI", command: "blender" },
] as const;

/** Locate only. In particular, do not use findExecutable: it runs --version. */
export async function locateCliTool(command: string): Promise<FoundCliTool["status"]> {
  try {
    const location = isAbsolute(command) ? executableExists(command) : await which(command);
    if (!location) return "not-found";
    const file = await stat(location);
    if (!file.isFile()) return "not-found";
    await access(location, process.platform === "win32" ? constants.F_OK : constants.X_OK);
    return "found";
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    return code === "ENOENT" || code === "ENOTDIR" || code === "EACCES" ? "not-found" : "unknown";
  }
}

/** Bound IO concurrency; lookup never starts CLI processes or returns resolved paths. */
export async function findCliTools(
  candidates: Array<{ name: string; command: string }>,
  locate: typeof locateCliTool,
  deadlineMs = 5000,
): Promise<FoundCliTool[]> {
  const results: FoundCliTool[] = [];
  let cursor = 0;
  const deadline = Date.now() + deadlineMs;
  let deadlineExpired = false;
  await Promise.all(
    Array.from({ length: Math.min(4, candidates.length) }, async () => {
      while (cursor < candidates.length) {
        const tool = candidates[cursor++];
        const remaining = deadline - Date.now();
        if (deadlineExpired || remaining <= 0) {
          results.push({ ...tool, status: "unknown" });
          continue;
        }
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
          const status = await Promise.race([
            locate(tool.command),
            new Promise<"unknown">((resolve) => {
              timeout = setTimeout(() => {
                deadlineExpired = true;
                resolve("unknown");
              }, remaining);
            }),
          ]);
          results.push({ ...tool, status });
        } catch {
          results.push({ ...tool, status: "unknown" });
        } finally {
          clearTimeout(timeout);
        }
      }
    }),
  );
  return results.sort((a, b) => a.name.localeCompare(b.name));
}
