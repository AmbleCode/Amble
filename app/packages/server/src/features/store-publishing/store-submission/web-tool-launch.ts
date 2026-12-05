import { homedir } from "node:os";
import { delimiter, isAbsolute } from "node:path";
import {
  resolveWindowsExecutable,
  resolveWindowsRuntimeShim,
} from "../../../utils/windows-launch.js";
import { isWindowsCommandScript } from "../../../utils/windows-command.js";

/** Resolve outside the project, including npm's Windows shims without invoking a shell. */
export function resolveWebToolLaunch(command: string, env: Record<string, string | undefined>) {
  const path = (env.PATH ?? env.Path ?? "").split(delimiter).filter(isAbsolute).join(delimiter);
  const toolEnv = { ...env, PATH: path, Path: path };
  if (process.platform !== "win32") return { command, args: [] as string[], env: toolEnv };
  const resolved = resolveWindowsExecutable(command, { cwd: homedir(), env: toolEnv });
  if (!resolved)
    throw Object.assign(new Error("Provider CLI is unavailable on this computer."), {
      code: "ENOENT",
    });
  const launch = isWindowsCommandScript(resolved)
    ? resolveWindowsRuntimeShim(resolved, { cwd: homedir(), env: toolEnv })
    : { command: resolved, args: [] as string[] };
  return { ...launch, env: toolEnv };
}
