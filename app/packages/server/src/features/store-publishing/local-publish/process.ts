import type { ChildProcess } from "node:child_process";
import type { LocalPublishCommand } from "@getpaseo/protocol/local-publish";
import { spawnProcess } from "../../../utils/spawn.js";
import { terminateWithTreeKill } from "../../../utils/tree-kill.js";
import { createExternalProcessEnv } from "../../../server/paseo-env.js";
import { LocalPublishError, LOCAL_PUBLISH_CODES } from "./errors.js";
import type { LocalPublishLimits } from "./types.js";

export function startCommand(
  command: LocalPublishCommand,
  cwd: string,
  env?: Record<string, string>,
): ChildProcess {
  return spawnProcess(command.command, command.args, {
    cwd,
    env: createExternalProcessEnv(process.env, env ?? {}),
    stdio: ["ignore", "pipe", "pipe"],
  });
}
export async function stopCommand(child: ChildProcess, limits: LocalPublishLimits): Promise<void> {
  const result = await terminateWithTreeKill(child, {
    gracefulTimeoutMs: limits.stopGraceMs,
    forceTimeoutMs: limits.stopForceMs,
  });
  if (result === "kill-timeout") throw new LocalPublishError(LOCAL_PUBLISH_CODES.UNAVAILABLE);
}
export async function runBuild(
  command: LocalPublishCommand,
  cwd: string,
  signal: AbortSignal,
  limits: LocalPublishLimits,
): Promise<void> {
  if (signal.aborted) throw new LocalPublishError(LOCAL_PUBLISH_CODES.BUILD_CANCELED);
  let child: ChildProcess;
  try {
    child = startCommand(command, cwd);
  } catch {
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.BUILD_FAILED);
  }
  let failure: LocalPublishError | null = null;
  let output = 0;
  let stopping: Promise<void> | null = null;
  const stop = (code: ConstructorParameters<typeof LocalPublishError>[0]) => {
    failure ??= new LocalPublishError(code);
    stopping ??= stopCommand(child, limits);
    void stopping.catch(() => {});
  };
  const consume = (data: Buffer) => {
    output += data.byteLength;
    if (output > limits.commandOutputBytes) stop(LOCAL_PUBLISH_CODES.CAPACITY);
  };
  child.stdout?.on("data", consume);
  child.stderr?.on("data", consume);
  const abort = () => stop(LOCAL_PUBLISH_CODES.BUILD_CANCELED);
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => stop(LOCAL_PUBLISH_CODES.BUILD_TIMEOUT), limits.commandTimeoutMs);
  try {
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once("error", reject);
      child.once("close", resolve);
    });
    if (stopping) await stopping;
    if (failure) throw failure;
    if (code !== 0) throw new LocalPublishError(LOCAL_PUBLISH_CODES.BUILD_FAILED);
  } catch (error) {
    if (failure) throw failure;
    if (error instanceof LocalPublishError) throw error;
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.BUILD_FAILED);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}
