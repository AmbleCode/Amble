import { spawn } from "node:child_process";
import { killWindowsProcessTree } from "../../../utils/windows-tree-kill.js";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Exec } from "./service.js";

const MAX_OUTPUT = 1_000_000;

interface Command {
  file: string;
  args: string[];
  /** Extra environment the command needs (for example to run Amble's own runtime as Node). */
  env?: Record<string, string>;
}

/**
 * Where these command-line tools are normally installed. The host daemon is started by the
 * desktop app, which often does not inherit the PATH of the person's shell, so a tool installed
 * with npm, winget, Scoop, Chocolatey or Homebrew can be missing from process.env.PATH.
 */
function wellKnownDirs(env: NodeJS.ProcessEnv): string[] {
  const home = env.USERPROFILE ?? env.HOME ?? os.homedir();
  const dirs: Array<string | undefined> =
    process.platform === "win32"
      ? [
          env.APPDATA && path.join(env.APPDATA, "npm"),
          env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Microsoft", "WinGet", "Links"),
          path.join(home, "scoop", "shims"),
          env.ChocolateyInstall && path.join(env.ChocolateyInstall, "bin"),
          env.ProgramData && path.join(env.ProgramData, "chocolatey", "bin"),
          env.ProgramFiles && path.join(env.ProgramFiles, "nodejs"),
          env.ProgramFiles && path.join(env.ProgramFiles, "Bitwarden CLI"),
          env.ProgramFiles && path.join(env.ProgramFiles, "1Password CLI"),
          env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Programs", "Bitwarden CLI"),
          env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Programs", "1Password CLI"),
          env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Microsoft", "WindowsApps"),
        ]
      : [
          "/opt/homebrew/bin",
          "/usr/local/bin",
          "/usr/bin",
          "/snap/bin",
          path.join(home, ".local", "bin"),
          path.join(home, ".npm-global", "bin"),
        ];
  return dirs.filter((dir): dir is string => Boolean(dir));
}

function searchDirs(env: NodeJS.ProcessEnv): string[] {
  const onPath = (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(Boolean);
  return [...onPath, ...wellKnownDirs(env).filter((dir) => !onPath.includes(dir))];
}

function findOnPath(name: string, env: NodeJS.ProcessEnv): string | null {
  const dirs = searchDirs(env);
  const exts =
    process.platform === "win32"
      ? (env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean)
      : [""];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, name + ext.toLowerCase());
      if (existsSync(candidate)) return candidate;
      const upper = path.join(dir, name + ext);
      if (existsSync(upper)) return upper;
    }
  }
  return null;
}

/**
 * Windows cannot spawn npm's `.cmd` shims without a shell, and we never use one (arguments
 * may contain user-supplied URLs). Resolve the shim to the Node script it launches and run
 * that with Node directly. Anything we cannot resolve safely is reported as missing.
 */
function resolveCommand(file: string, args: string[], env: NodeJS.ProcessEnv): Command {
  if (process.platform !== "win32") {
    const found = findOnPath(file, env);
    return { file: found ?? file, args };
  }
  const found = findOnPath(file, env);
  if (!found) return { file, args };
  const ext = path.extname(found).toLowerCase();
  if (ext !== ".cmd" && ext !== ".bat") return { file: found, args };
  const shimDir = path.dirname(found);
  let script: string | null = null;
  try {
    const match = /"%dp0%[\\/]*([^"]+?\.m?c?js)"/i.exec(readFileSync(found, "utf8"));
    if (match) script = path.join(shimDir, match[1]);
  } catch {
    // Fall through to missing.
  }
  if (!script || !existsSync(script)) return { file, args };
  const bundledNode = path.join(shimDir, "node.exe");
  const node = existsSync(bundledNode) ? bundledNode : findOnPath("node", env);
  if (node) return { file: node, args: [script, ...args] };
  // No Node on this computer's PATH: run the script with the runtime Amble itself is running on.
  return {
    file: process.execPath,
    args: [script, ...args],
    env: { ELECTRON_RUN_AS_NODE: "1" },
  };
}

/**
 * What `bw` and `op` need to run, reach their server and find their own settings. The host
 * service's environment holds other credentials, so nothing else is passed on.
 */
const PASSED_ENV =
  /^(PATH|PATHEXT|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|HOME|HOMEDRIVE|HOMEPATH|USER|USERNAME|LOGNAME|USERPROFILE|APPDATA|LOCALAPPDATA|PROGRAMDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|CHOCOLATEYINSTALL|LANG|LC_.*|XDG_.*|DBUS_SESSION_BUS_ADDRESS|(HTTPS?|NO|ALL)_PROXY|NODE_EXTRA_CA_CERTS|SSL_CERT_(FILE|DIR)|BITWARDENCLI_.*|BW_.*|OP_.*)$/i;

function passedEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([name]) => PASSED_ENV.test(name)));
}

/** Spawns without a shell, with a hard timeout and bounded output. */
export function createNodeExec(): Exec {
  return (file, args, options) =>
    new Promise((resolve, reject) => {
      const env = { ...passedEnv(process.env), ...options.env };
      const command = resolveCommand(file, args, env);
      const child = spawn(command.file, command.args, {
        shell: false,
        windowsHide: true,
        env: { ...env, ...command.env },
        stdio: ["pipe", "pipe", "ignore"],
      });
      let stdout = "";
      const timer = setTimeout(() => {
        if (process.platform === "win32" && child.pid) {
          void killWindowsProcessTree(child.pid).catch(() => child.kill());
        } else {
          child.kill();
        }
        reject(new Error("timeout"));
      }, options.timeoutMs);
      child.stdout.on("data", (chunk: Buffer) => {
        if (stdout.length < MAX_OUTPUT) stdout += chunk.toString("utf8");
      });
      child.on("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ stdout, exitCode: code ?? -1 });
      });
      child.stdin.on("error", () => {});
      child.stdin.end(options.stdin ?? "");
    });
}
