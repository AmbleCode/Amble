#!/usr/bin/env node
// Launches the dev daemon, the app or the desktop shell for the `paseo.json` services.
//
// The services used to put `VAR=value ./script.sh` straight into `paseo.json`. That is POSIX
// shell syntax: Windows runs service commands through cmd.exe, which fails with "not
// recognized" (exit 9009) before anything starts. This launcher sets the environment itself and
// picks the launcher that works on the host, so the same `paseo.json` entry runs everywhere.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { homeIsMissing, seedTestEnvironment } from "./seed-test-env.mjs";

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
      env: serviceEnvironment(name, env),
    };
  }
  if (service.windowsScript) {
    // The Windows desktop launcher manages its own home under `.dev` and refuses a custom home
    // without a matching config, so it gets a clean environment rather than the POSIX one.
    const clean = { ...env };
    if (!env.AMBLE_DEV_KEEP_ENV) {
      for (const key of Object.keys(clean)) if (INHERITED_INSTALL_ENV.test(key)) delete clean[key];
    }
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
    env: serviceEnvironment(name, env),
  };
}

/**
 * A first run starts with the example projects, Bots and chats. Only a home that does not exist yet
 * is seeded: an existing home is never reseeded implicitly (use `npm run dev:seed`), a custom home
 * is the person's own, and `AMBLE_DEV_NO_SEED=1` keeps the first run empty.
 */
export function seedFirstRun(env, root = appRoot, seed = seedTestEnvironment) {
  if (env.AMBLE_DEV_NO_SEED === "1" || env.AMBLE_HOME || env.LYRE_HOME || env.PASEO_HOME)
    return false;
  const base = env.PASEO_WORKTREE_PATH || root;
  const homes = ["amble-home", "paseo-home"].map((name) => path.join(base, ".dev", name));
  if (!homes.every(homeIsMissing)) return false;
  try {
    seed({ home: homes[0] }, { root: base, env });
    return true;
  } catch (error) {
    console.error(`Skipped the example data: ${error.message}`);
    return false;
  }
}

function main() {
  const name = process.argv[2];
  let plan;
  try {
    plan = serviceCommand(name, process.env);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  if (name === "daemon" || name === "desktop") seedFirstRun(process.env);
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
