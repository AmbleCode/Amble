// Portions Copyright (c) 2026 Lovecast Inc. MIT License.
// Modified by Amble: lifecycle JSON input/bounded capture.
import { spawnOwnedPipedProcess, type OwnedPipedProcess } from "../../../utils/project-process.js";
import type { EnvironmentRunner, EnvironmentRunInput, EnvironmentRunResult } from "./ports.js";

/** Uses Amble's existing owned process groups/Windows job helper, never a raw PID kill. */
export function createEnvironmentCommandRunner(options: {
  /** Host-selected environment. No ambient account credentials are added by this feature. */
  environment(input: EnvironmentRunInput): Promise<NodeJS.ProcessEnv>;
  launch?: typeof spawnOwnedPipedProcess;
}): EnvironmentRunner {
  return {
    async run(input): Promise<EnvironmentRunResult> {
      const env = await options.environment(input);
      if (input.signal.aborted) return { exitCode: null, stdout: "", uncertain: true };
      let child: OwnedPipedProcess;
      try {
        child = (options.launch ?? spawnOwnedPipedProcess)(input.command.file, input.command.args, {
          cwd: input.cwd,
          env,
          beforeSpawn: input.beforeSpawn,
          stdio: "pipe",
        });
      } catch {
        return { exitCode: null, stdout: "", uncertain: true };
      }
      return new Promise((resolve) => {
        let bytes = 0;
        const chunks: Buffer[] = [];
        let uncertain = false;
        let settled = false;
        let stopping: Promise<void> | undefined;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const stop = () => {
          uncertain = true;
          stopping ??= child.stop();
          // A failed kill is still an unknown provider result. Never return process diagnostics.
          void stopping.then(
            () => finish(null),
            () => finish(null),
          );
        };
        const complete = async (exitCode: number | null): Promise<EnvironmentRunResult> => {
          clearTimeout(timer);
          input.signal.removeEventListener("abort", stop);
          try {
            await (stopping ?? child.stop());
          } catch {
            uncertain = true;
          }
          return {
            exitCode,
            stdout: uncertain ? "" : Buffer.concat(chunks).toString("utf8"),
            uncertain,
          };
        };
        const finish = (exitCode: number | null) => {
          if (settled) return;
          settled = true;
          void complete(exitCode).then(resolve);
        };
        child.stdout.on("data", (chunk: Buffer | string) => {
          if (settled) return;
          const buffer = Buffer.from(chunk);
          bytes += buffer.length;
          if (bytes > 32 * 1024) {
            stop();
            return;
          }
          chunks.push(buffer);
        });
        // Drain without retaining or publishing potentially secret output.
        child.stderr.resume();
        child.stdin.on("error", stop);
        child.stdout.on("error", stop);
        child.stderr.on("error", stop);
        child.once("exit", () => {
          // The Windows owner retains the job/helper after leader exit until Stop proves
          // the whole tree empty. Request cleanup now, then let close drain result bytes.
          stopping ??= child.stop();
          void stopping.catch(() => {
            uncertain = true;
          });
        });
        child.once("error", () => {
          uncertain = true;
          void finish(null);
        });
        child.once("close", (code: number | null) => {
          void finish(code);
        });
        timer = setTimeout(stop, input.command.timeoutSeconds * 1000);
        input.signal.addEventListener("abort", stop, { once: true });
        if (input.signal.aborted) stop();
        else child.stdin.end(`${JSON.stringify(input.context)}\n`);
      });
    },
  };
}
