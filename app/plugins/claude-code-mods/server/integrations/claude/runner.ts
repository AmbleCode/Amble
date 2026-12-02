import spawn from "cross-spawn";
import { spawn as spawnNative } from "node:child_process";
import type { RunClaude } from "./index.js";

export interface RunnerDependencies {
  platform: NodeJS.Platform;
  spawn: typeof spawn;
  spawnKiller: typeof spawnNative;
}

const unavailable = () =>
  new Error(
    "CLAUDE_MODS_UNAVAILABLE: Claude Code could not run on this computer. Check its Agent software settings.",
  );
const aborted = (signal: AbortSignal) =>
  signal.reason instanceof Error && signal.reason.message.startsWith("CLAUDE_MODS_")
    ? signal.reason
    : unavailable();
const cleanupUnconfirmed = () =>
  new Error(
    "CLAUDE_MODS_CLEANUP_UNCONFIRMED: The result is unknown because command cleanup could not be confirmed. Check Claude Code and restart this computer's Amble host before making another change.",
  );

// Own the command and its descendants, including Git downloads launched by Claude.
// The caller supplies one deadline for the entire RPC, rather than one per command.
export function createRunner(
  signal: AbortSignal,
  dependencies: RunnerDependencies = {
    platform: process.platform,
    spawn,
    spawnKiller: spawnNative,
  },
): RunClaude {
  return (launch, args) =>
    new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(aborted(signal));
        return;
      }
      const child = dependencies.spawn(launch.command, [...launch.args, ...args], {
        env: launch.env,
        shell: false,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        detached: dependencies.platform !== "win32",
      });
      let stdout = "";
      let bytes = 0;
      let stopped = false;
      let failure: Error | undefined;
      let killer: ReturnType<typeof spawnNative> | undefined;
      let killTimeout: ReturnType<typeof setTimeout> | undefined;
      let cleanupTimeout: ReturnType<typeof setTimeout> | undefined;
      let childTerminal = false;
      let killerTerminal = true;
      let cleanupExpired = false;
      let exitCode = 1;
      let settled = false;
      const settle = () => {
        if (settled || (!cleanupExpired && (!childTerminal || !killerTerminal))) return;
        settled = true;
        signal.removeEventListener("abort", abort);
        if (killTimeout) clearTimeout(killTimeout);
        if (cleanupTimeout) clearTimeout(cleanupTimeout);
        if (failure) reject(failure);
        else resolve({ code: exitCode, stdout });
      };
      const stop = (error: Error) => {
        if (stopped) return;
        stopped = true;
        failure = error;
        // Bound the whole cleanup, including an absent child close (for example,
        // a descendant retaining a pipe after the tree helper has exited).
        cleanupTimeout = setTimeout(() => {
          failure = cleanupUnconfirmed();
          cleanupExpired = true;
          killer?.kill();
          child.kill();
          settle();
        }, 3000);
        cleanupTimeout.unref();
        if (!child.pid) {
          child.kill();
          return;
        }
        if (dependencies.platform === "win32") {
          killerTerminal = false;
          killer = dependencies.spawnKiller(
            "taskkill.exe",
            ["/pid", String(child.pid), "/T", "/F"],
            {
              shell: false,
              windowsHide: true,
              stdio: "ignore",
            },
          );
          killer.once("error", () => child.kill());
          killer.once("close", (code) => {
            killerTerminal = true;
            if (killTimeout) clearTimeout(killTimeout);
            if (code !== 0) {
              failure = cleanupUnconfirmed();
              child.kill();
            }
            settle();
          });
          killTimeout = setTimeout(() => {
            killer?.kill();
            child.kill();
          }, 1500);
          killTimeout.unref();
        } else {
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {
            child.kill("SIGKILL");
          }
        }
      };
      const abort = () => stop(aborted(signal));
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
      const collect = (chunk: Buffer, capture: boolean) => {
        if (stopped) return;
        bytes += chunk.length;
        if (bytes > 1024 * 1024)
          stop(new Error("CLAUDE_MODS_OUTPUT_LIMIT: Claude Code returned too much output."));
        else if (capture) stdout += chunk.toString("utf8");
      };
      child.stdout?.on("data", (chunk: Buffer) => collect(chunk, true));
      child.stderr?.on("data", (chunk: Buffer) => collect(chunk, false));
      child.once("error", () => {
        failure ??= unavailable();
      });
      child.once("close", (code) => {
        childTerminal = true;
        exitCode = code ?? 1;
        // Keep the mutation slot until the owned tree helper is terminal too.
        settle();
      });
    });
}
