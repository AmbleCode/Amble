import { existsSync } from "node:fs";
import { createExternalCommandProcessEnv, type ProcessEnvRecord } from "../server/paseo-env.js";
import {
  spawnOwnedPipedProcess,
  projectJobHelperPath,
  type OwnedPipedProcess,
} from "./project-process.js";
import { resolveWindowsExecutable, resolveWindowsRuntimeShim } from "./windows-launch.js";
import { isWindowsCommandScript } from "./windows-command.js";

export function ownedGitExecutionAvailable(): boolean {
  return process.platform !== "win32" || existsSync(projectJobHelperPath());
}

/** Fixed Git launch, sanitized by the existing external-process environment owner. */
export function spawnOwnedGitProcess(
  args: string[],
  options: { cwd: string; envOverlay?: ProcessEnvRecord; beforeSpawn?(): void },
): OwnedPipedProcess {
  const env = createExternalCommandProcessEnv(
    "git",
    process.env,
    ...(options.envOverlay ? [options.envOverlay] : []),
  );
  let command = "git",
    preparedArgs = args;
  if (process.platform === "win32") {
    const launch = { cwd: options.cwd, env };
    const file = resolveWindowsExecutable("git", launch);
    if (!file) throw new Error("GIT_EXECUTION_UNAVAILABLE");
    if (isWindowsCommandScript(file)) {
      const shim = resolveWindowsRuntimeShim(file, launch);
      command = shim.command;
      preparedArgs = [...shim.args, ...args];
    } else command = file;
  }
  return spawnOwnedPipedProcess(command, preparedArgs, {
    cwd: options.cwd,
    env,
    beforeSpawn: options.beforeSpawn,
  });
}
