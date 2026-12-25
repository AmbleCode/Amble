import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createDevelopmentInputWatcher } from "./dev-server-watch-files.mjs";

export function devServerWatchArgs(foundationRoot) {
  return [fileURLToPath(import.meta.url), "--root", foundationRoot];
}

// Watch the worker's inputs explicitly: its imports belong to a child process.
// Launch the established supervisor directly, preserving its normal Node IPC
// and daemon lifecycle without a second TypeScript development wrapper.
export async function watchDevServer(foundationRoot) {
  const requireFoundation = createRequire(path.join(foundationRoot, "package.json"));
  // The default facade forwards spawn only to teardown, not command launch.
  // Its exported core supports the direct-process/stdio override below.
  const concurrently = requireFoundation("concurrently").createConcurrently;
  const server = path.join(foundationRoot, "packages/server");
  // Match dev-runner's environment preparation. Existing test-home/listen
  // overrides win; environment edits require relaunching this watcher.
  requireFoundation("dotenv").config({ path: path.join(server, ".env"), quiet: true });
  let disposeInputs;
  let running;
  let timer;
  let restarting = false;
  let requested = false;
  let stopped = false;
  let finish;
  const completed = new Promise((resolve) => {
    finish = resolve;
  });

  async function stopWorker() {
    const current = running;
    running = undefined;
    if (!current) return;
    for (const command of current.commands) command.kill("SIGTERM");
    await current.result.catch(() => {});
  }

  async function restart() {
    requested = true;
    if (restarting) return;
    restarting = true;
    try {
      while (requested) {
        requested = false;
        if (stopped) break;
        await stopWorker();
        if (stopped) break;
        running = concurrently(
          [{ command: "node --import tsx scripts/supervisor-entrypoint.ts --dev", cwd: server }],
          {
            raw: true,
            successCondition: "all",
            // Only the watcher consumes terminal input. The daemon's nested
            // supervisor/worker must not share that readable pipe on Windows.
            spawn: (_command, options) =>
              spawn(
                process.execPath,
                ["--import", "tsx", "scripts/supervisor-entrypoint.ts", "--dev"],
                {
                  ...options,
                  stdio: ["ignore", "inherit", "inherit"],
                  windowsHide: true,
                },
              ),
          },
        );
        void running.result.catch(() => {
          if (!stopped && !restarting)
            console.error("AMBLE_DEV_SOURCE_WORKER_FAILED: Fix the error and save to reload.");
        });
      }
    } finally {
      restarting = false;
    }
  }

  function schedule(reason) {
    if (stopped) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      process.stdout.write(`AMBLE_DEV_SOURCE_RELOAD: ${reason}\n`);
      void restart();
    }, 400);
  }

  async function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    disposeInputs?.();
    process.stdin.off("data", manualReload);
    process.stdin.pause();
    await stopWorker();
    if (process.connected) process.disconnect();
    finish();
  }

  function manualReload(data) {
    if (String(data).includes("\n")) schedule("Manual restart.");
  }

  try {
    disposeInputs = await createDevelopmentInputWatcher({
      foundationRoot,
      onChange: schedule,
      onError: (error) => {
        console.error(`AMBLE_DEV_SOURCE_WATCH_FAILED: ${error.message}`);
        process.exitCode = 1;
        void stop();
      },
    });
    process.stdin.on("data", manualReload);
    for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, stop);
    process.on("message", (message) => {
      if (message?.type === "amble-dev-watch-stop") void stop();
    });
    await restart();
    await completed;
  } finally {
    disposeInputs?.();
    await stop();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { root: { type: "string" } } });
  if (!values.root) throw new Error("AMBLE_DEV_SOURCE_ROOT_REQUIRED");
  await watchDevServer(path.resolve(values.root));
}
