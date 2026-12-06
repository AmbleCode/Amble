import { spawn } from "node:child_process";
import type { HarnessCommand, HarnessCommandResult } from "../../src/features/app-development/native-app-preview/validation/fetch-project.js";

const OUTPUT_LIMIT = 256 * 1024;

export function runHarnessProcess(
  command: HarnessCommand,
  environment: NodeJS.ProcessEnv,
  timeoutMs = 20 * 60_000,
): Promise<HarnessCommandResult> {
  return new Promise((resolve) => {
    const child = spawn(command.command, command.args, {
      cwd: command.cwd,
      env: environment,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const append = (current: string, chunk: Buffer) =>
      (current + chunk.toString("utf8")).slice(-OUTPUT_LIMIT);
    child.stdout.on("data", (chunk: Buffer) => (stdout = append(stdout, chunk)));
    child.stderr.on("data", (chunk: Buffer) => (stderr = append(stderr, chunk)));
    const timer = setTimeout(() => {
      stderr += `\nharness: killed after ${timeoutMs} ms`;
      child.kill();
    }, timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}
