import { readFileSync, statSync } from "node:fs";
import { win32 } from "node:path";

import {
  defaultWindowsExecutableResolver,
  type WindowsLaunchOptions,
} from "./windows-executable-resolver.js";

// Files consulted while resolving one shim, so a cached shim result can be
// re-validated with plain stats instead of re-reading and re-parsing the shim.
let trackedFiles: Map<string, boolean> | null = null;

function isFile(file: string): boolean {
  let result = false;
  try {
    result = statSync(file).isFile();
  } catch {
    result = false;
  }
  trackedFiles?.set(file, result);
  return result;
}

/**
 * Resolve `command` the way a Windows child process would: cwd first, then the
 * child PATH in order, trying PATHEXT in order. Memoized (see
 * windows-executable-resolver.ts); a cold walk is bounded and falls back to the
 * plain command name instead of blocking the daemon for an unbounded time.
 */
export function resolveWindowsExecutable(
  command: string,
  options: WindowsLaunchOptions,
): string | null {
  return defaultWindowsExecutableResolver.resolveSync(command, options);
}

/** Non-blocking variant for callers that can await (no synchronous filesystem walk). */
export function resolveWindowsExecutableAsync(
  command: string,
  options: WindowsLaunchOptions,
): Promise<string | null> {
  return defaultWindowsExecutableResolver.resolve(command, options);
}

/** Drop cached lookups; call after an install, PATH change or spawn ENOENT. */
export function invalidateWindowsExecutableCache(command?: string): void {
  if (command === undefined) {
    defaultWindowsExecutableResolver.invalidate();
    shimCache.clear();
  } else {
    defaultWindowsExecutableResolver.invalidateCommand(command);
    shimCache.clear();
  }
}

interface ShimCacheEntry {
  mtimeMs: number;
  size: number;
  files: Array<[string, boolean]>;
  launch: { command: string; args: string[] };
  expiresAt: number;
}

const SHIM_CACHE_TTL_MS = 60_000;
const SHIM_CACHE_MAX = 128;
const shimCache = new Map<string, ShimCacheEntry>();

type ShimRuntime = "node" | "bun";

function npmRuntimeShimPrefix(runtime: ShimRuntime): string {
  return [
    "@ECHO off",
    "GOTO start",
    ":find_dp0",
    "SET dp0=%~dp0",
    "EXIT /b",
    ":start",
    "SETLOCAL",
    "CALL :find_dp0",
    "",
    `IF EXIST "%dp0%\\${runtime}.exe" (`,
    `  SET "_prog=%dp0%\\${runtime}.exe"`,
    ") ELSE (",
    `  SET "_prog=${runtime}"`,
    "  SET PATHEXT=%PATHEXT:;.JS;=;%",
    ")",
    "",
    "",
  ].join("\n");
}

function npmLauncherTemplate(cli: "npm" | "npx"): string {
  const variable = `${cli.toUpperCase()}_CLI_JS`;
  return [
    ":: Created by npm, please don't edit manually.",
    "@ECHO OFF",
    "",
    "SETLOCAL",
    "",
    'SET "NODE_EXE=%~dp0\\node.exe"',
    'IF NOT EXIST "%NODE_EXE%" (',
    '  SET "NODE_EXE=node"',
    ")",
    "",
    'SET "NPM_PREFIX_JS=%~dp0\\node_modules\\npm\\bin\\npm-prefix.js"',
    `SET "${variable}=%~dp0\\node_modules\\npm\\bin\\${cli}-cli.js"`,
    'FOR /F "delims=" %%F IN (\'CALL "%NODE_EXE%" "%NPM_PREFIX_JS%"\') DO (',
    `  SET "NPM_PREFIX_${variable}=%%F\\node_modules\\npm\\bin\\${cli}-cli.js"`,
    ")",
    `IF EXIST "%NPM_PREFIX_${variable}%" (`,
    `  SET "${variable}=%NPM_PREFIX_${variable}%"`,
    ")",
    "",
    `"%NODE_EXE%" "%${variable}%" %*`,
  ].join("\n");
}

// npm's own launcher selects a globally updated CLI using npm-prefix.js. Keep
// that selection, but pass every path/argument to native Node without cmd.exe.
// This constant program receives data only through argv, never interpolation.
const npmLauncher = `
const { execFileSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const { basename, join } = require('node:path');
const [prefixScript, fallback, ...args] = process.argv.slice(1);
let entry = fallback;
try {
  const prefix = execFileSync(process.execPath, [prefixScript], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true,
  }).trim();
  const candidate = join(prefix, 'node_modules', 'npm', 'bin', basename(fallback));
  if (existsSync(candidate)) entry = candidate;
} catch {}
process.argv = [process.execPath, entry, ...args];
process.execArgv = [];
require(entry);
`;

function resolveRuntime(
  directory: string,
  runtime: ShimRuntime,
  options: WindowsLaunchOptions,
): string {
  const adjacentRuntime = win32.join(directory, `${runtime}.exe`);
  const command = isFile(adjacentRuntime)
    ? adjacentRuntime
    : resolveWindowsExecutable(`${runtime}.exe`, options);
  if (!command)
    throw Object.assign(
      new Error(
        `${
          runtime === "node" ? "Node" : "Bun"
        } executable was not found in the child process search path`,
      ),
      { code: "ENOENT" },
    );
  return command;
}

function unsupportedShim(): Error {
  return Object.assign(
    new Error(
      "Unsupported Windows command script; configure its executable and entry-point arguments directly",
    ),
    { code: "ENOEXEC" },
  );
}

/** A recognized forwarding script that names a file which is not there. */
function missingShimTarget(): Error {
  return Object.assign(unsupportedShim(), { missingTarget: true });
}

/** A path under `directory`; rejects absolute paths and `..` escapes. */
function containedPath(directory: string, relative: string): string | null {
  if (win32.isAbsolute(relative) || win32.parse(relative).root) return null;
  const resolved = win32.resolve(directory, relative);
  const root = directory.endsWith(win32.sep) ? directory : directory + win32.sep;
  return resolved.toLowerCase().startsWith(root.toLowerCase()) ? resolved : null;
}

/**
 * RubyGems generates a `.bat` next to every installed executable that runs the
 * adjacent `ruby.exe` with the extensionless binstub. This exact forwarding form
 * (fastlane.bat, for one) has no other commands or expansion, so it can launch
 * without a shell. Anything that adds behavior stays rejected below.
 */
function resolveRubyGemsBinstub(
  source: string,
  shim: string,
  directory: string,
): { command: string; args: string[] } | null {
  const match = /^@echo off\n@"%~dp0([^"%\r\n]+\.exe)" "(%~dpn0|%~dp0([^"%\r\n]+))" %\*$/iu.exec(
    source,
  );
  if (!match) return null;
  const executable = containedPath(directory, match[1]!);
  const entry =
    match[2]!.toLowerCase() === "%~dpn0"
      ? containedPath(directory, win32.basename(shim, win32.extname(shim)))
      : containedPath(directory, match[3]!);
  if (!executable || !entry) return null;
  if (!isFile(executable) || !isFile(entry)) throw missingShimTarget();
  return { command: executable, args: [entry] };
}

const npmNativeShimPrefix = [
  "@ECHO off",
  "GOTO start",
  ":find_dp0",
  "SET dp0=%~dp0",
  "EXIT /b",
  ":start",
  "SETLOCAL",
  "CALL :find_dp0",
  "",
].join("\n");

function resolveNpmNativeShim(source: string, directory: string): string | null {
  if (!source.toLowerCase().startsWith(npmNativeShimPrefix.toLowerCase())) return null;
  const target = /^"%dp0%\\([^"%\r\n]+\.exe)"[ \t]+%\*$/iu.exec(
    source.slice(npmNativeShimPrefix.length),
  );
  if (!target) return null;
  if (win32.parse(target[1]!).root) throw unsupportedShim();
  const executable = win32.resolve(directory, target[1]!);
  if (!isFile(executable)) throw missingShimTarget();
  return executable;
}

function parseWindowsRuntimeShim(
  shim: string,
  options: WindowsLaunchOptions,
): { command: string; args: string[] } {
  if (!isFile(shim) || statSync(shim).size > 16 * 1024) throw unsupportedShim();
  const source = readFileSync(shim, "utf8").replace(/\r\n/g, "\n").trimEnd();
  const directory = win32.dirname(shim);
  // npm uses this form for packages such as OpenCode that ship a native .exe.
  // Resolve its literal target and preserve argv without evaluating any batch code.
  const nativeExecutable = resolveNpmNativeShim(source, directory);
  if (nativeExecutable) return { command: nativeExecutable, args: [] };
  const rubyGemsBinstub = resolveRubyGemsBinstub(source, shim, directory);
  if (rubyGemsBinstub) return rubyGemsBinstub;
  for (const cli of ["npm", "npx"] as const) {
    if (source.toLowerCase() !== npmLauncherTemplate(cli).toLowerCase()) continue;
    const prefix = win32.join(directory, "node_modules", "npm", "bin", "npm-prefix.js");
    const entry = win32.join(directory, "node_modules", "npm", "bin", `${cli}-cli.js`);
    if (!isFile(prefix) || !isFile(entry)) throw missingShimTarget();
    return {
      command: resolveRuntime(directory, "node", options),
      args: ["-e", npmLauncher, prefix, entry],
    };
  }
  let command: string;
  let entry: string;
  const runtime = (["node", "bun"] as const).find((candidate) =>
    source.toLowerCase().startsWith(npmRuntimeShimPrefix(candidate).toLowerCase()),
  );
  if (runtime) {
    const tail = source.slice(npmRuntimeShimPrefix(runtime).length);
    const target =
      /^endLocal & goto #_undefined_# 2>NUL \|\| title %COMSPEC% & "%_prog%"[ \t]+"%dp0%\\([^"%\r\n]+)" %\*$/iu.exec(
        tail,
      );
    if (!target || win32.isAbsolute(target[1]!)) throw unsupportedShim();
    command = resolveRuntime(directory, runtime, options);
    entry = win32.resolve(directory, target[1]!);
  } else {
    // Also support a literal, complete forwarding wrapper used by custom Node
    // launchers. Reject environment expansion, extra commands and interpreter flags.
    const literal =
      /^@echo off\nsetlocal\n"([^"%\r\n]+\.exe)" "([^"%\r\n]+\.(?:[cm]?js))" %\*$/iu.exec(source);
    if (!literal || !win32.isAbsolute(literal[1]!) || !win32.isAbsolute(literal[2]!)) {
      throw unsupportedShim();
    }
    command = literal[1]!;
    entry = literal[2]!;
  }
  if (!isFile(entry)) throw missingShimTarget();
  return { command, args: [entry] };
}

function shimCacheKey(shim: string, options: WindowsLaunchOptions): string {
  const env = options.env;
  const value = (name: string) => {
    const key = Object.keys(env)
      .sort()
      .find((entry) => entry.toUpperCase() === name);
    return key === undefined ? null : env[key];
  };
  return JSON.stringify([shim, options.cwd, value("PATH"), value("PATHEXT")]);
}

/**
 * Recognize complete native-executable or Node/Bun forwarding shims, never a batch fragment.
 * No batch code is evaluated, so JSON, multiline prompts and metacharacters stay
 * native argv. Unknown wrappers may contain setup semantics and must not be
 * partially interpreted or passed to cmd.exe with untrusted arguments.
 *
 * A successful result is cached for the shim's lifetime while its size, mtime and
 * every file the resolution consulted are unchanged; failures are never cached.
 */
export function resolveWindowsRuntimeShim(
  shim: string,
  options: WindowsLaunchOptions,
): { command: string; args: string[] } {
  const key = shimCacheKey(shim, options);
  const cached = shimCache.get(key);
  if (cached) {
    try {
      const current = statSync(shim);
      if (
        cached.expiresAt > Date.now() &&
        current.mtimeMs === cached.mtimeMs &&
        current.size === cached.size &&
        isFileNoTrack(cached.launch.command) &&
        cached.files.every(([file, expected]) => isFileNoTrack(file) === expected)
      ) {
        return { command: cached.launch.command, args: [...cached.launch.args] };
      }
    } catch {
      // fall through to a full, authoritative resolution
    }
    shimCache.delete(key);
  }
  const outer = trackedFiles;
  const files = new Map<string, boolean>();
  trackedFiles = files;
  try {
    const launch = parseWindowsRuntimeShim(shim, options);
    const current = statSync(shim);
    if (shimCache.size >= SHIM_CACHE_MAX) {
      const oldest = shimCache.keys().next().value;
      if (oldest !== undefined) shimCache.delete(oldest);
    }
    shimCache.set(key, {
      mtimeMs: current.mtimeMs,
      size: current.size,
      files: [...files],
      launch: { command: launch.command, args: [...launch.args] },
      expiresAt: Date.now() + SHIM_CACHE_TTL_MS,
    });
    return launch;
  } finally {
    trackedFiles = outer;
  }
}

/**
 * True for a recognized forwarding script whose runtime or target is gone, so it cannot start. A
 * script of any other form is not broken: the provider launcher runs it through cmd.exe.
 */
export function isBrokenWindowsRuntimeShim(shim: string, options: WindowsLaunchOptions): boolean {
  try {
    resolveWindowsRuntimeShim(shim, options);
    return false;
  } catch (error) {
    const { code, missingTarget } = error as NodeJS.ErrnoException & { missingTarget?: boolean };
    if (code === "ENOENT") return true;
    if (code === "ENOEXEC") return missingTarget === true;
    throw error;
  }
}

function isFileNoTrack(file: string): boolean {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}
