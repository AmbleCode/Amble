import { spawn } from "node:child_process";
import { once } from "node:events";
import type {
  HarnessCommand,
  HarnessCommandResult,
} from "../../src/features/app-development/native-app-preview/validation/fetch-project.js";

const OUTPUT_LIMIT = 256 * 1024;

export async function runHarnessProcess(
  command: HarnessCommand,
  environment: NodeJS.ProcessEnv,
  timeoutMs = 20 * 60_000,
): Promise<HarnessCommandResult> {
  let stdout = "";
  let stderr = "";
  const child = spawn(command.command, command.args, {
    cwd: command.cwd,
    env: environment,
    shell: false,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const append = (current: string, chunk: Buffer) =>
    (current + chunk.toString("utf8")).slice(-OUTPUT_LIMIT);
  child.stdout.on("data", (chunk: Buffer) => (stdout = append(stdout, chunk)));
  child.stderr.on("data", (chunk: Buffer) => (stderr = append(stderr, chunk)));
  const timer = setTimeout(() => {
    stderr += `\nharness: killed after ${timeoutMs} ms`;
    child.kill();
  }, timeoutMs);
  const failed = (error: unknown) => ({
    code: -1 as number | null,
    extra: error instanceof Error ? error.message : String(error),
  });
  const outcome = await Promise.race([
    once(child, "close").then(([code]) => ({ code: code as number | null, extra: "" })),
    once(child, "error").then(([error]) => failed(error), failed),
  ]).catch(failed);
  clearTimeout(timer);
  return { code: outcome.code, stdout, stderr: `${stderr}${outcome.extra}` };
}
