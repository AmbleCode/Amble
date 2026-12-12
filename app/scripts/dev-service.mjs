#!/usr/bin/env node
// Launches the dev daemon, the app or the desktop shell for the `paseo.json` services.
//
// The services used to put `VAR=value ./script.sh` straight into `paseo.json`. That is POSIX
// shell syntax: Windows runs service commands through cmd.exe, which fails with "not
// recognized" (exit 9009) before anything starts. This launcher sets the environment itself and
// picks the launcher that works on the host, so the same `paseo.json` entry runs everywhere.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { seedTestEnvironment } from "./seed-test-env.mjs";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SERVICES = {
  daemon: { script: "scripts/dev-daemon.sh", daemonPortVar: "PASEO_PORT", skipServerBuild: true },
  app: { script: "scripts/dev-app.sh", daemonPortVar: "PASEO_SERVICE_DAEMON_PORT" },
  desktop: {
    script: "packages/desktop/scripts/dev.sh",
    windowsScript: "packages/desktop/scripts/dev.ps1",
    daemonPortVar: "PASEO_SERVICE_DAEMON_PORT",
  },
};

// A development daemon started from a chat or terminal inherits the real install's home and
// cloud settings. They take precedence over the development home, so they are dropped here.
const INHERITED_INSTALL_ENV = /^(AMBLE|LYRE|PASEO)_(HOME|DEV_ROOT|LISTEN|CLOUD_.*|FLY_BOTS_.*)$/;

/** The environment without the real install's settings (`AMBLE_DEV_KEEP_ENV=1` keeps them). */
function withoutInstallEnv(env) {
  if (env.AMBLE_DEV_KEEP_ENV) return { ...env };
  return Object.fromEntries(
    Object.entries(env).filter(([key]) => !INHERITED_INSTALL_ENV.test(key)),
  );
}

export function serviceEnvironment(name, env, cwd = process.cwd()) {
  const service = SERVICES[name];
  if (!service) throw new Error(`Unknown dev service "${name}". Use daemon, app or desktop.`);
  const base = env.PASEO_WORKTREE_PATH || cwd;
  const daemonPort = env[service.daemonPortVar] || "6768";
  return {
    PASEO_DEV_MANAGED_HOME: "1",
    PASEO_DEV_ROOT: base,
    PASEO_HOME: path.join(base, ".dev", "paseo-home"),
    ...(service.skipServerBuild ? { PASEO_SKIP_DEV_SERVER_BUILD: "1" } : {}),
    PASEO_LISTEN: `0.0.0.0:${daemonPort}`,
    ...(name === "daemon" ? {} : { PASEO_DEV_DAEMON_ENDPOINT: `localhost:${daemonPort}` }),
    ...(name === "daemon" ? {} : { EXPO_PORT: env.PASEO_PORT || "" }),
  };
}

/**
 * The Windows desktop launcher reads its daemon port and Metro origin from the managed home's
 * config. When Amble assigns the service its own ports, record them there so the app does not
 * reuse another dev daemon or Metro that is already running on the default ports.
 */
export function windowsDevConfig(existing, daemonPort, metroPort) {
  const origin = `http://localhost:${metroPort}`;
  const daemon = existing.daemon ?? {};
  const origins = daemon.cors?.allowedOrigins ?? [];
  return {
    ...existing,
    version: existing.version ?? 1,
    daemon: {
      ...daemon,
      listen: `127.0.0.1:${daemonPort}`,
      cors: { ...daemon.cors, allowedOrigins: [...new Set([...origins, origin])] },
    },
  };
}

function applyServicePorts(env, base) {
  if (!env.PASEO_SERVICE_DAEMON_PORT || !env.PASEO_PORT) return;
  if (env.AMBLE_HOME || env.PASEO_HOME) return; // a custom home is the user's own to configure
  const home = path.join(base, ".dev", "amble-home");
  const file = path.join(home, "config.json");
  let existing = {};
  try {
    existing = JSON.parse(readFileSync(file, "utf8"));
  } catch {}
  mkdirSync(home, { recursive: true });
  writeFileSync(
    file,
    `${JSON.stringify(windowsDevConfig(existing, env.PASEO_SERVICE_DAEMON_PORT, env.PASEO_PORT), null, 2)}
`,
  );
}

function gitBash(env) {
  const candidates = [
    env.ProgramFiles && path.join(env.ProgramFiles, "Git", "bin", "bash.exe"),
    env["ProgramFiles(x86)"] && path.join(env["ProgramFiles(x86)"], "Git", "bin", "bash.exe"),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Programs", "Git", "bin", "bash.exe"),
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate));
}

export function serviceCommand(name, env, platform = process.platform) {
  const service = SERVICES[name];
  if (platform !== "win32") {
    return {
      command: "bash",
      args: [path.join(appRoot, service.script)],
      env: { ...withoutInstallEnv(env), ...serviceEnvironment(name, env) },
      replaceEnv: true,
    };
  }
  if (service.windowsScript) {
    // The Windows desktop launcher manages its own home under `.dev` and refuses a custom home
    // without a matching config, so it gets a clean environment rather than the POSIX one.
    const clean = withoutInstallEnv(env);
    if (env.PASEO_PORT) clean.EXPO_PORT = env.PASEO_PORT;
    applyServicePorts(
      { ...env, ...(env.AMBLE_DEV_KEEP_ENV ? {} : { AMBLE_HOME: "", PASEO_HOME: "" }) },
      env.PASEO_WORKTREE_PATH || appRoot,
    );
    return {
      command: "powershell.exe",
      args: [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        path.join(appRoot, service.windowsScript),
      ],
      env: clean,
      replaceEnv: true,
    };
  }
  const bash = gitBash(env);
  if (!bash) {
    throw new Error(
      `The ${name} dev service needs Git for Windows (bash.exe), which was not found. Install Git for Windows or run it from a bash shell.`,
    );
  }
  return {
    command: bash,
    args: [path.join(appRoot, service.script)],
    env: { ...withoutInstallEnv(env), ...serviceEnvironment(name, env) },
    replaceEnv: true,
  };
}

/** A home that has never been used: absent, or holding only the recorded service ports. */
function homeIsUnused(home) {
  return !existsSync(home) || readdirSync(home).every((entry) => entry === "config.json");
}

/**
 * A first run starts with the example projects, Bots and chats. It fills the home the service
 * reads. A used home is never reseeded implicitly (use `npm run dev:seed`), a home kept with
 * `AMBLE_DEV_KEEP_ENV` is the person's own, and `AMBLE_DEV_NO_SEED=1` keeps the first run empty.
 */
export function seedFirstRun(
  name,
  env,
  { root = appRoot, platform = process.platform, seed = seedTestEnvironment } = {},
) {
  const own = withoutInstallEnv(env);
  if (own.AMBLE_DEV_NO_SEED === "1" || own.AMBLE_HOME || own.LYRE_HOME || own.PASEO_HOME)
    return false;
  const base = own.PASEO_WORKTREE_PATH || root;
  // The Windows desktop launcher manages `amble-home`; the other launchers use `paseo-home`.
  const folder = platform === "win32" && SERVICES[name].windowsScript ? "amble-home" : "paseo-home";
  const home = path.join(base, ".dev", folder);
  if (!homeIsUnused(home)) return false;
  try {
    seed({ home }, { root: base, env: own });
    return true;
  } catch (error) {
    console.error(`Skipped the example data: ${error.message}`);
    return false;
  }
}

function main() {
  const name = process.argv[2];
  // Before planning: planning records the service ports in the home that seeding rebuilds.
  if (name === "daemon" || name === "desktop") seedFirstRun(name, process.env);
  let plan;
  try {
    plan = serviceCommand(name, process.env);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  const child = spawn(plan.command, plan.args, {
    cwd: appRoot,
    env: plan.replaceEnv ? plan.env : { ...process.env, ...plan.env },
    stdio: "inherit",
  });
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
    process.on(signal, () => child.kill(signal));
  child.on("error", (error) => {
    console.error(`Could not start the ${name} dev service: ${error.message}`);
    process.exit(1);
  });
  child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
