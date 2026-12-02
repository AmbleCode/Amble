// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { spawnProcess } from "../../utils/spawn.js";
import { isWindowsCommandScript } from "../../utils/windows-command.js";
import { resolveWindowsExecutable, resolveWindowsRuntimeShim } from "../../utils/windows-launch.js";

import type { PluginManifest } from "./manifest.js";

const OUTPUT_LIMIT = 64 * 1024;

export async function runPluginBuild(
  directory: string,
  commands: PluginManifest["build"],
  logger: { info(data: Record<string, unknown>, message: string): void },
  environment: NodeJS.ProcessEnv,
): Promise<void> {
  for (const command of commands ?? []) {
    logger.info({ directory, command }, "Running plugin build command");
    const result = await run(command, directory, environment);
    if (result.stdout)
      logger.info({ directory, command, output: result.stdout }, "Plugin build stdout");
    if (result.stderr)
      logger.info({ directory, command, output: result.stderr }, "Plugin build stderr");
    if (result.error) {
      throw new Error(
        `Plugin build command failed to start: ${formatCommand(command)}\n${result.error.message}`,
      );
    }
    if (result.exitCode !== 0) {
      throw new Error(
        `Plugin build command failed (exit ${result.exitCode}): ${formatCommand(command)}${formatOutput(result)}`,
      );
    }
  }
}

function run(
  command: string[],
  directory: string,
  environment: NodeJS.ProcessEnv,
): Promise<CommandResult> {
  return new Promise((resolve) => {
    const launch = resolveLaunch(command, directory, environment);
    const child = spawnProcess(launch.executable, launch.arguments_, {
      cwd: directory,
      env: environment,
    });
    let stdout = "";
    let stderr = "";
    let error: Error | undefined;
    child.stdout?.on("data", (chunk: Buffer | string) => {
      stdout = appendOutput(stdout, chunk.toString());
    });
    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderr = appendOutput(stderr, chunk.toString());
    });
    child.once("error", (spawnError) => {
      error = spawnError;
    });
    child.once("close", (exitCode) => resolve({ exitCode, stdout, stderr, error }));
  });
}

function appendOutput(current: string, next: string): string {
  return `${current}${next}`.slice(-OUTPUT_LIMIT);
}

function formatCommand(command: string[]): string {
  return command.map((argument) => JSON.stringify(argument)).join(" ");
}

function formatOutput(result: CommandResult): string {
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n").trim();
  return output ? `\n${output}` : "";
}

interface CommandResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  error?: Error;
}

/**
 * On Windows a build command that names a command script (`npm.cmd`, `pnpm.cmd`, `tsc.cmd`) is
 * launched as the program it forwards to, the way Git is. A script that is not a recognized
 * forwarding shim is refused instead of being handed to cmd, where its arguments could be
 * reinterpreted. A name that is not found is left to fail as before.
 */
function resolveLaunch(
  command: string[],
  directory: string,
  environment: NodeJS.ProcessEnv,
): { executable: string; arguments_: string[] } {
  const executable = command[0]!;
  const arguments_ = command.slice(1);
  if (process.platform !== "win32") return { executable, arguments_ };
  const launch = { cwd: directory, env: environment };
  const file = resolveWindowsExecutable(executable, launch);
  if (!file) return { executable, arguments_ };
  if (!isWindowsCommandScript(file)) return { executable: file, arguments_ };
  const shim = resolveWindowsRuntimeShim(file, launch);
  return { executable: shim.command, arguments_: [...shim.args, ...arguments_] };
}
