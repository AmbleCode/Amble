import { spawn } from "node:child_process";
import { killWindowsProcessTree } from "../../../utils/windows-tree-kill.js";
import { projectToolDirectory } from "../../../utils/project-tool-directory.js";
import { access, realpath, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * Lowest Node.js and npm that every bundled provider package accepts. Read from the
 * `engines` fields in the bundled lockfiles: Pi needs >=22.19.0, Oh My Pi >=22.12.0 and
 * Claude Code >=22.0.0; Amble's own private copy is newer than all of them. npm 10 ships
 * with Node 22 and reads the lockfileVersion 3 files used by `npm ci`.
 */
export const MINIMUM_SYSTEM_NODE = "22.19.0";
export const MINIMUM_SYSTEM_NPM = "10.0.0";

export interface SystemNodeRuntime {
  /** Resolved (symlink-free) node executable; never a version-manager shim. */
  node: string;
  nodeVersion: string;
  /** npm's own CLI script, run as `node <npmCli>`; npm.cmd and shell shims are never run. */
  npmCli: string;
  npmVersion: string;
}

export type SystemNodeProbe =
  | ({ status: "usable" } & SystemNodeRuntime)
  | {
      status: "too-old";
      component: "node" | "npm";
      node: string;
      nodeVersion: string;
      npmVersion: string | null;
    }
  | { status: "unusable"; reason: "node-failed" | "npm-not-found" | "npm-failed" | "timeout" }
  | { status: "missing" };

export interface RunResult {
  code: number | null;
  stdout: string;
  timedOut: boolean;
}
export type ProbeRunner = (
  executable: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number },
) => Promise<RunResult>;

export interface ProbeOptions {
  /** Defaults to the daemon's PATH. */
  pathEnv?: string;
  platform?: NodeJS.Platform;
  /** PATH entries inside these directories are ignored (project or working directories). */
  untrustedRoots?: string[];
  /** Neutral directory for the probe processes; never a project directory. */
  cwd?: string;
  run?: ProbeRunner;
  /** Test seams; default to the real filesystem. */
  isFile?: (candidate: string) => Promise<boolean>;
  resolveRealPath?: (candidate: string) => Promise<string>;
  nodeTimeoutMs?: number;
  npmTimeoutMs?: number;
  env?: NodeJS.ProcessEnv;
}

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)/;

function parse(version: string): [number, number, number] | null {
  const match = VERSION.exec(version.trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

export function versionAtLeast(version: string, minimum: string): boolean {
  const a = parse(version);
  const b = parse(minimum);
  if (!a || !b) return false;
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return a[index]! > b[index]!;
  }
  return true;
}

function flavorFor(platform: NodeJS.Platform) {
  return platform === "win32" ? path.win32 : path.posix;
}

function inside(flavor: typeof path.posix, root: string, candidate: string, ci: boolean): boolean {
  const fold = (value: string) => (ci ? value.toLowerCase() : value);
  const relative = flavor.relative(fold(flavor.resolve(root)), fold(flavor.resolve(candidate)));
  return relative === "" || (!relative.startsWith("..") && !flavor.isAbsolute(relative));
}

/**
 * Absolute, trusted PATH directories in order. Relative, empty and "." entries resolve
 * against the current directory, so they are dropped, as are entries inside a project or
 * working directory. Standard install locations are appended because a desktop-launched
 * daemon often has a short PATH.
 */
export function trustedPathEntries(options: ProbeOptions = {}): string[] {
  const platform = options.platform ?? process.platform;
  const flavor = flavorFor(platform);
  const ci = platform === "win32";
  const roots = options.untrustedRoots ?? [process.cwd()];
  const source = options.pathEnv ?? process.env.PATH ?? process.env.Path ?? "";
  const extra =
    platform === "win32"
      ? [path.win32.join(process.env.ProgramFiles ?? "C:\\Program Files", "nodejs")]
      : ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"];
  const seen = new Set<string>();
  const entries: string[] = [];
  for (const raw of [...source.split(flavor.delimiter), ...extra]) {
    const entry = raw.trim().replace(/^"(.*)"$/, "$1");
    if (!entry || !flavor.isAbsolute(entry)) continue;
    if (roots.some((root) => inside(flavor, root, entry, ci))) continue;
    const key = ci ? entry.toLowerCase() : entry;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push(entry);
  }
  return entries;
}

/** Variables that version managers need to resolve their shim; nothing else is inherited. */
const PROBE_ENV_KEYS = [
  "HOME",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "SystemRoot",
  "WINDIR",
  "ProgramFiles",
  "TEMP",
  "TMP",
  "TMPDIR",
  "LANG",
  "VOLTA_HOME",
  "FNM_DIR",
  "FNM_MULTISHELL_PATH",
  "NVM_DIR",
  "NVM_HOME",
  "NVM_SYMLINK",
];

function probeEnvironment(source: NodeJS.ProcessEnv, nodeDirectory: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of PROBE_ENV_KEYS) if (source[key]) env[key] = source[key];
  // NODE_OPTIONS, NODE_PATH, npm_config_* and proxy variables are deliberately absent.
  env.PATH = nodeDirectory;
  env.CI = "1";
  env.npm_config_update_notifier = "false";
  return env;
}

export const runProbeCommand: ProbeRunner = (executable, args, { cwd, env, timeoutMs }) =>
  new Promise<RunResult>((resolve) => {
    let stdout = "";
    let timedOut = false;
    let settled = false;
    const stopTimer = () => clearTimeout(timer);
    const finish = (code: number | null) => {
      if (settled) return;
      settled = true;
      stopTimer();
      resolve({ code, stdout, timedOut });
    };
    const child = spawn(executable, args, {
      cwd,
      env,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const timer = setTimeout(() => {
      timedOut = true;
      if (process.platform === "win32" && child.pid) {
        void killWindowsProcessTree(child.pid).catch(() => child.kill("SIGKILL"));
      } else {
        child.kill("SIGKILL");
      }
      finish(null);
    }, timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => {
      if (stdout.length < 4096) stdout += chunk.toString();
    });
    child.once("error", () => finish(null));
    child.once("close", (code) => finish(code));
  });

async function defaultIsFile(candidate: string): Promise<boolean> {
  try {
    if (!(await stat(candidate)).isFile()) return false;
    if (process.platform !== "win32") await access(candidate, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function npmCliCandidates(platform: NodeJS.Platform, nodePath: string): string[] {
  const flavor = flavorFor(platform);
  const directory = flavor.dirname(nodePath);
  return platform === "win32"
    ? [flavor.join(directory, "node_modules", "npm", "bin", "npm-cli.js")]
    : [
        flavor.join(directory, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"),
        flavor.join(directory, "node_modules", "npm", "bin", "npm-cli.js"),
      ];
}

/**
 * Finds a Node.js and npm already on this computer that are new enough for the bundled
 * providers. Read-only: it spawns `node` and `node npm-cli.js` with `--version`-class
 * arguments only, from a neutral directory, with a short timeout and an allow-listed
 * environment. A `node` on PATH that is only a version-manager shim is asked for its real
 * `process.execPath`; the install later runs that real binary, never the shim.
 */
export async function probeSystemNode(options: ProbeOptions = {}): Promise<SystemNodeProbe> {
  const platform = options.platform ?? process.platform;
  const run = options.run ?? runProbeCommand;
  const isFile = options.isFile ?? defaultIsFile;
  const resolve = options.resolveRealPath ?? realpath;
  const cwd = options.cwd ?? tmpdir();
  const source = options.env ?? process.env;
  const name = platform === "win32" ? "node.exe" : "node";
  const flavor = flavorFor(platform);

  let failure: SystemNodeProbe = { status: "missing" };
  let tooOld: SystemNodeProbe | undefined;
  for (const directory of trustedPathEntries(options)) {
    const candidate = flavor.join(directory, name);
    if (!(await isFile(candidate))) continue;
    const identity = await run(
      candidate,
      ["-p", "JSON.stringify([process.versions.node,process.execPath])"],
      {
        cwd,
        env: probeEnvironment(source, directory),
        timeoutMs: options.nodeTimeoutMs ?? 5000,
      },
    );
    if (identity.timedOut) {
      failure = { status: "unusable", reason: "timeout" };
      continue;
    }
    let reported: [string, string];
    try {
      const parsed: unknown = JSON.parse(identity.stdout.trim());
      if (
        identity.code !== 0 ||
        !Array.isArray(parsed) ||
        typeof parsed[0] !== "string" ||
        typeof parsed[1] !== "string" ||
        !flavor.isAbsolute(parsed[1])
      )
        throw new Error("shape");
      reported = [parsed[0], parsed[1]];
    } catch {
      failure = { status: "unusable", reason: "node-failed" };
      continue;
    }
    const [nodeVersion, execPath] = reported;
    if (!parse(nodeVersion)) {
      failure = { status: "unusable", reason: "node-failed" };
      continue;
    }
    let node: string;
    try {
      node = await resolve(execPath);
    } catch {
      failure = { status: "unusable", reason: "node-failed" };
      continue;
    }
    if (!versionAtLeast(nodeVersion, MINIMUM_SYSTEM_NODE)) {
      tooOld ??= {
        status: "too-old",
        component: "node",
        node,
        nodeVersion,
        npmVersion: null,
      };
      continue;
    }
    let cli: string | undefined;
    for (const option of npmCliCandidates(platform, node)) {
      if (await isFile(option)) {
        cli = await resolve(option).catch(() => undefined);
        if (cli) break;
      }
    }
    if (!cli) {
      failure = { status: "unusable", reason: "npm-not-found" };
      continue;
    }
    const npm = await run(node, [cli, "--version"], {
      cwd,
      env: probeEnvironment(source, flavor.dirname(node)),
      timeoutMs: options.npmTimeoutMs ?? 15000,
    });
    if (npm.timedOut) {
      failure = { status: "unusable", reason: "timeout" };
      continue;
    }
    const npmVersion = npm.stdout.trim();
    if (npm.code !== 0 || !parse(npmVersion)) {
      failure = { status: "unusable", reason: "npm-failed" };
      continue;
    }
    if (!versionAtLeast(npmVersion, MINIMUM_SYSTEM_NPM)) {
      tooOld ??= { status: "too-old", component: "npm", node, nodeVersion, npmVersion };
      continue;
    }
    return { status: "usable", node, nodeVersion, npmCli: cli, npmVersion };
  }
  return tooOld ?? failure;
}

/**
 * Environment for `npm ci` with a system npm. Starts from the same hermetic environment as
 * the private copy and additionally ignores the system npm's own global config, so the
 * registry, cache and user config stay the ones Amble writes under the install root.
 */
export function systemInstallEnvironment(base: NodeJS.ProcessEnv, root: string): NodeJS.ProcessEnv {
  return {
    ...base,
    npm_config_globalconfig: path.join(root, projectToolDirectory(root), "npmrc-global"),
    npm_config_update_notifier: "false",
  };
}
