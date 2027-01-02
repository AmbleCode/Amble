import { spawn, type ChildProcess } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { TestAmbleDaemon } from "./paseo-daemon.js";

interface CliOptions {
  daemon: Pick<TestAmbleDaemon, "port" | "paseoHome">;
  args: string[];
  agentId?: string;
  cwd?: string;
}

interface CliResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

// The first CLI start on a cold runner compiles its sources and has taken over 20 seconds.
const CLI_TIMEOUT_MS = 60_000;
const REPORT_WAIT_MS = 5_000;

// Says on stderr that the CLI reached its exit, which tells a command that never finished from a
// process that cannot shut down.
const MARK_EXIT = `data:text/javascript,${encodeURIComponent(
  'import { writeSync } from "node:fs"; process.on("exit", (code) => writeSync(2, "[cli-exit " + code + " after " + Math.round(process.uptime() * 1000) + "ms]\\n"));',
)}`;

/** What the kernel says each thread of a stuck process is waiting in. Linux only. */
function describeThreads(pid: number): string {
  try {
    return readdirSync(`/proc/${pid}/task`)
      .map((task) => {
        const read = (name: string) =>
          readFileSync(`/proc/${pid}/task/${task}/${name}`, "utf8").trim();
        const state = read("stat").split(") ").at(-1)?.charAt(0);
        return `${task} ${read("comm")} state=${state} wchan=${read("wchan")}`;
      })
      .join("\n");
  } catch (error) {
    return `unavailable: ${String(error)}`;
  }
}

/**
 * Kills a CLI that outlives its limit, after recording what was keeping it alive. The signal asks
 * Node for its diagnostic report (active handles and stacks) on stderr; Windows has no such signal.
 */
function killStuckCli(child: ChildProcess, record: (diagnostics: string) => void): () => void {
  let killTimer: NodeJS.Timeout | undefined;
  const limit = setTimeout(() => {
    record(`CLI still running after ${CLI_TIMEOUT_MS}ms. Threads:\n${describeThreads(child.pid!)}`);
    if (process.platform !== "win32") child.kill("SIGUSR2");
    killTimer = setTimeout(() => child.kill("SIGKILL"), REPORT_WAIT_MS);
  }, CLI_TIMEOUT_MS);
  return () => {
    clearTimeout(limit);
    clearTimeout(killTimer);
  };
}

export function runPaseoCli({ daemon, args, agentId, cwd }: CliOptions): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        "--no-warnings",
        "--report-on-signal",
        "--report-compact",
        "--report-filename=stderr",
        "--import",
        MARK_EXIT,
        "--conditions=source",
        "--import",
        import.meta.resolve("tsx"),
        fileURLToPath(new URL("../../../../cli/src/index.ts", import.meta.url)),
        "--host",
        `127.0.0.1:${daemon.port}`,
        ...args,
      ],
      {
        cwd,
        env: {
          ...Object.fromEntries(
            Object.entries(process.env).filter(([key]) => !key.startsWith("PASEO_")),
          ),
          PASEO_AGENT_ID: agentId,
          PASEO_HOME: daemon.paseoHome,
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    let diagnostics = "";
    const stopWatching = killStuckCli(child, (found) => {
      diagnostics = found;
    });
    child.once("error", (error) => {
      stopWatching();
      reject(error);
    });
    child.once("close", (exitCode, signal) => {
      stopWatching();
      // A CLI that answered the report signal still counts as stuck.
      if (signal || diagnostics) {
        reject(
          new Error(`CLI exited on ${signal ?? exitCode}:\n${diagnostics}\n${stdout}\n${stderr}`),
        );
      } else {
        resolve({ exitCode, stdout, stderr: stderr.replace(/\[cli-exit [^\]]*\]\n/, "") });
      }
    });
  });
}
