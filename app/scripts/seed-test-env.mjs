#!/usr/bin/env node
// `npm run dev:seed`: empties and refills the managed development home with example projects,
// Bots and chats, so the new Bots layout can be tried without real data.
//
// It only ever touches a home under this checkout's `.dev` folder. The real `~/.amble`,
// `~/.lyre-foundation` and `~/.paseo` are never read or written, and nothing here uses a network or
// a provider account. The records are written by the daemon's own storage modules
// (`packages/server/src/server/dev-seed/seed-test-env.ts`), so their format cannot drift from what it reads.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PID_FILES = ["lyre.pid", "amble.pid", "paseo.pid"];
const HOME_VARIABLES = ["AMBLE_HOME", "LYRE_HOME", "PASEO_HOME"];

export class SeedRefusal extends Error {}

/** The managed development home of a checkout (`<root>/.dev/amble-home`). */
export function defaultSeedHome(root = appRoot) {
  return path.join(root, ".dev", "amble-home");
}

function samePath(a, b) {
  const left = path.resolve(a);
  const right = path.resolve(b);
  return process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;
}

function isInside(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function real(target) {
  // Resolve the part that exists, so a link cannot make a path outside `.dev` look inside it.
  let existing = path.resolve(target);
  const rest = [];
  while (!existsSync(existing)) {
    rest.unshift(path.basename(existing));
    const parent = path.dirname(existing);
    if (parent === existing) break;
    existing = parent;
  }
  return path.join(realpathSync(existing), ...rest);
}

/** True when the process with this id exists (a permission error still means it exists). */
export function processIsAlive(pid, kill = process.kill.bind(process)) {
  try {
    kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

/** The pid recorded by a daemon that was started on this home, if its process is still alive. */
export function liveDaemonPid(home, alive = processIsAlive) {
  for (const name of PID_FILES) {
    const file = path.join(home, name);
    if (!existsSync(file)) continue;
    let pid;
    try {
      pid = JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, "")).pid;
    } catch {
      throw new SeedRefusal(
        `${file} cannot be read, so Amble cannot tell whether a daemon is using this home. Stop the daemon and delete that file first.`,
      );
    }
    if (Number.isInteger(pid) && pid > 0 && alive(pid)) return pid;
  }
  return null;
}

/**
 * Checks everything that must hold before the home is emptied, and returns the home to seed.
 * `requested` is the home the person asked for (`--home`); absent means the managed default.
 */
export function assertSeedableHome({
  root = appRoot,
  requested,
  env = process.env,
  alive = processIsAlive,
}) {
  const devRoot = path.join(root, ".dev");
  const home = path.resolve(requested ?? defaultSeedHome(root));
  for (const name of HOME_VARIABLES) {
    const value = env[name];
    if (value && !samePath(value, home)) {
      throw new SeedRefusal(
        `${name} points at ${value}, which is not the home being seeded (${home}). Unset it and run again; the seed never touches another home.`,
      );
    }
  }
  if (path.basename(devRoot) !== ".dev" || !isInside(devRoot, home)) {
    throw new SeedRefusal(
      `${home} is not inside ${devRoot}. The seed only rebuilds a home under this checkout's .dev folder.`,
    );
  }
  if (!isInside(real(devRoot), real(home))) {
    throw new SeedRefusal(`${home} resolves outside ${devRoot} through a link. Refusing.`);
  }
  if (samePath(path.dirname(home), devRoot) === false) {
    throw new SeedRefusal(`${home} must be a direct child of ${devRoot}.`);
  }
  const pid = liveDaemonPid(home, alive);
  if (pid !== null) {
    throw new SeedRefusal(
      `A daemon (pid ${pid}) is running on ${home}. Stop it first, then run the seed again.`,
    );
  }
  return home;
}

/** Where the throwaway example repositories go: the shared test folder, outside the repository. */
export function defaultProjectsRoot(root = appRoot) {
  const common = path.resolve(root, "..", "..", "..");
  const inCommonRoot = path.basename(path.resolve(root, "..", "..")) === "worktrees";
  return inCommonRoot
    ? path.join(common, "tmp", "amble-test-projects")
    : path.join(root, ".dev", "test-projects");
}

export function emptyHome(home) {
  if (existsSync(home)) {
    for (const entry of readdirSync(home))
      rmSync(path.join(home, entry), { recursive: true, force: true });
  } else {
    mkdirSync(home, { recursive: true });
  }
}

/** True when a managed home has not been created yet (used to seed only a first run). */
export function homeIsMissing(home) {
  return !existsSync(home);
}

function parseArguments(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index];
    if (flag === "--home") options.home = argv[++index];
    else if (flag === "--projects-root") options.projectsRoot = argv[++index];
    else
      throw new SeedRefusal(
        `Unknown option ${flag}. Use --home <dir under .dev> or --projects-root <dir>.`,
      );
  }
  return options;
}

export function seedTestEnvironment(options = {}, { root = appRoot, env = process.env } = {}) {
  const home = assertSeedableHome({ root, requested: options.home, env });
  const projectsRoot = path.resolve(options.projectsRoot ?? defaultProjectsRoot(root));
  emptyHome(home);
  const writer = path.join(
    root,
    "packages",
    "server",
    "src",
    "server",
    "dev-seed",
    "seed-test-env.ts",
  );
  const examples = path.resolve(root, "..", "examples");
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", writer, home, projectsRoot, ...(existsSync(examples) ? [examples] : [])],
    {
      cwd: path.join(root, "packages", "server"),
      encoding: "utf8",
      env: { ...env, AMBLE_HOME: "", LYRE_HOME: "", PASEO_HOME: "" },
    },
  );
  if (result.status !== 0) {
    throw new Error(`The seed could not write the home: ${result.stderr || result.stdout}`);
  }
  return { home, projectsRoot, summary: JSON.parse(result.stdout.trim().split("\n").at(-1)) };
}

function main() {
  try {
    const { home, projectsRoot, summary } = seedTestEnvironment(
      parseArguments(process.argv.slice(2)),
    );
    console.log(`Amble test environment written to ${home}`);
    console.log(`  Projects (${summary.projects.length}): ${summary.projects.join(", ")}`);
    console.log(`  Example repositories: ${projectsRoot}`);
    console.log(`  Bots (${summary.bots.length}): ${summary.bots.join(", ")}`);
    console.log(`  Bots projects: ${summary.botProjects.join(", ")}`);
    console.log(`  Chats: ${summary.agents.length}; schedules: ${summary.schedules.join(", ")}`);
    console.log(
      "Start the dev daemon on this home, e.g. AMBLE_HOME=<home> npm run dev:server (nothing here can run a model).",
    );
  } catch (error) {
    console.error(error instanceof SeedRefusal ? `Refused: ${error.message}` : error.message);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
