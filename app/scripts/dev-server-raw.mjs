import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { developmentHomeDir } from "./development-home.mjs";
import { devServerWatchArgs } from "./dev-server-watch.mjs";

// Start the foundation dev daemon without touching the product home.
//
// `resolveAmbleHomePath` defaults to `~/.amble`, which is the home the
// installed Amble app's daemon already holds, so a bare `dev:server:raw` used to die with
// "Another Amble daemon is already running". Default to the same dev home and port the
// repo's backend and preview launchers use (`<project>/.dev/amble-home`,
// `PASEO_PORT || 6768`) so running this directly is still compatible with `preview`.
//
// An inherited AMBLE_HOME, legacy home override or PASEO_LISTEN wins, so launching through
// scripts/start-amble-backend.mjs keeps its exact plan.
const foundationRoot = fileURLToPath(new URL("../", import.meta.url));
const projectRoot = path.resolve(foundationRoot, "..");
const daemonHome =
  process.env.AMBLE_HOME ?? process.env.PASEO_HOME ?? developmentHomeDir(projectRoot);

const listen =
  process.env.AMBLE_LISTEN ??
  process.env.LYRE_LISTEN ??
  process.env.PASEO_LISTEN ??
  "127.0.0.1:6768";

const env = {
  ...process.env,
  AMBLE_HOME: daemonHome,
  PASEO_HOME: daemonHome,
  AMBLE_LISTEN: listen,
  PASEO_LISTEN: listen,
};

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const watch = env.PASEO_DEV_SERVER_WATCH === "1";
// The supervisor-runtime export otherwise resolves to its old dist snapshot,
// even though its entry and daemon worker run as TypeScript. This condition is
// inherited by the supervisor/worker and is scoped to the opt-in test process.
if (watch) env.NODE_OPTIONS = `${env.NODE_OPTIONS ?? ""} --conditions=source`.trim();
const command = watch ? process.execPath : npm;
const args = watch
  ? devServerWatchArgs(foundationRoot)
  : ["run", "dev", "--workspace=@getpaseo/server"];
const cwd = watch ? path.join(foundationRoot, "packages/server") : foundationRoot;

// Node refuses to spawn .cmd shims without a shell (EINVAL) on Windows, and using
// shell:true would re-concatenate arguments (DEP0190), so run cmd.exe explicitly.
const child =
  process.platform === "win32" && !watch
    ? spawn(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", [npm, ...args].join(" ")], {
        cwd,
        env,
        stdio: "inherit",
        windowsHide: true,
      })
    : spawn(command, args, { cwd, env, stdio: "inherit", windowsHide: true });

for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.once("error", (error) => {
  console.error(`LYRE_DEV_SERVER_START_FAILED: ${error.message}`);
  process.exitCode = 1;
});
child.once("exit", (code) => {
  process.exitCode = code ?? 1;
});
