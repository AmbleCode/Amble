/**
 * Locating and launching the installed Amble CLI.
 *
 * Both halves are ports. The parent owns composition; the defaults here are the
 * narrowest thing that works without a shell.
 *
 * No shell is used, ever. A Amble home is a person-selected path, so a command
 * line built by string concatenation for `cmd.exe` would be an injection surface
 * for the extension's own most privileged action. On Windows the installed
 * aliases are npm `.cmd` shims, and Node refuses to spawn a `.cmd` with
 * `shell: false` (verified: `spawn` throws `EINVAL`). The default runner
 * therefore resolves a real script entry and runs it argv-only under a Node
 * runtime, and fails closed with `AMBLE_LOCAL_HOST_CLI_MISSING` when it cannot.
 * A caller that knows its own Node or CLI entry injects `executablePath`, or the
 * whole `runCli` port, and gets full argv-only execution on every platform.
 */
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { localHostError } from "./errors";
import { CLI_ALIASES, CLI_PACKAGE, type CliRequest, type CliResult } from "./cli";

export type FileProbe = (absolutePath: string) => boolean;

export interface ResolveExecutableDependencies {
  /** Existence check for a candidate absolute path. */
  probe?: FileProbe;
  /** Directories searched for an alias, in order. */
  pathDirectories?: readonly string[];
  /** Host platform; overridden in tests. */
  platform?: NodeJS.Platform;
}

function windowsExtensions(platform: NodeJS.Platform): readonly string[] {
  if (platform !== "win32") return [""];
  return [".cmd", ".exe", ".bat", ".ps1", ""];
}

function defaultPathDirectories(platform: NodeJS.Platform): readonly string[] {
  const fromEnv = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  const home = homedir();
  const npmGlobal = platform === "win32" ? [join(home, "AppData", "Roaming", "npm")] : [];
  return [...npmGlobal, ...fromEnv, ...npmGlobal, join(home, ".local", "bin")];
}

/**
 * Finds an installed alias on PATH. Aliases are tried in order, so a machine with
 * the current `amble` name and an older `amble-foundation` name resolves to the
 * current one. Returns `null` rather than throwing so the caller reports a
 * single actionable installation failure instead of a resolution loop.
 */
export function resolveCliExecutable(deps: ResolveExecutableDependencies = {}): string | null {
  const platform = deps.platform ?? process.platform;
  const probe = deps.probe ?? ((path: string) => existsSync(path));
  const directories = deps.pathDirectories ?? defaultPathDirectories(platform);
  const extensions = windowsExtensions(platform);
  for (const alias of CLI_ALIASES) {
    for (const directory of directories) {
      for (const extension of extensions) {
        const candidate = join(directory, `${alias}${extension}`);
        let found: boolean;
        try {
          found = probe(candidate);
        } catch {
          found = false;
        }
        if (found) return candidate;
      }
    }
  }
  return null;
}

export interface NodeRuntime {
  /** Executable that can run a script argv-only. */
  readonly executable: string;
  /** Extra environment this runtime requires, such as `ELECTRON_RUN_AS_NODE`. */
  readonly env: Readonly<Record<string, string>>;
}

/**
 * A VS Code extension host runs inside Electron, whose `process.execPath` is the
 * editor binary. With `ELECTRON_RUN_AS_NODE` set, that same binary runs plain
 * scripts argv-only. This is the only default runtime available here; nothing is
 * written to disk and no inspector is opened.
 */
export function editorNodeRuntime(executablePath: string = process.execPath): NodeRuntime {
  return { executable: executablePath, env: { ELECTRON_RUN_AS_NODE: "1" } };
}

export interface CliLaunchPlan {
  readonly executable: string;
  readonly argv: readonly string[];
  readonly env: NodeJS.ProcessEnv;
}

/**
 * Converts a resolved alias into something spawnable.
 *
 * POSIX needs nothing. On Windows a `.cmd`/`.bat` shim is unusable without a
 * shell, so the npm layout's real script entry is used instead. npm writes its
 * global shims either directly in the prefix, beside
 * `<prefix>/node_modules/<package>`, or in `<prefix>/bin`, beside
 * `<prefix>/lib/node_modules/<package>`, so both prefixes are tried. Returns
 * `null` when neither layout is recognised and the caller fails closed rather
 * than falling back to a shell.
 */
export function planCliLaunch(
  aliasPath: string,
  deps: { runtime: NodeRuntime; probe?: FileProbe; platform?: NodeJS.Platform },
): CliLaunchPlan | null {
  const platform = deps.platform ?? process.platform;
  const probe = deps.probe ?? ((path: string) => existsSync(path));
  const isWindowsShim = /\.(?:cmd|bat)$/i.test(aliasPath);
  if (platform !== "win32" || !isWindowsShim) {
    return { executable: aliasPath, argv: [], env: {} };
  }
  const shimDirectory = dirname(aliasPath);
  const prefixes = [shimDirectory, dirname(shimDirectory)];
  const candidates: string[] = [];
  for (const prefix of prefixes) {
    candidates.push(join(prefix, "node_modules", CLI_PACKAGE, "bin", "amble"));
    candidates.push(join(prefix, "lib", "node_modules", CLI_PACKAGE, "bin", "amble"));
  }
  const entry = candidates.find((candidate) => {
    try {
      return probe(candidate);
    } catch {
      return false;
    }
  });
  if (!entry) return null;
  return { executable: deps.runtime.executable, argv: [entry], env: { ...deps.runtime.env } };
}

/** Normalises a caller-supplied executable to one absolute path. */
export function assertConfiguredExecutable(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    throw localHostError("AMBLE_LOCAL_HOST_CLI_MISSING");
  }
  return resolve(value.trim());
}

export function runCliProcess(request: CliRequest, runtime?: NodeRuntime): Promise<CliResult> {
  const plan = planCliLaunch(request.executable, {
    runtime: runtime ?? editorNodeRuntime(),
  });
  if (plan === null) {
    return Promise.reject(
      localHostError("AMBLE_LOCAL_HOST_CLI_MISSING", { operation: request.verb }),
    );
  }
  return spawnPlan(request, plan);
}

/**
 * Per-stream cap on captured CLI output.
 *
 * `daemon status` answers with a few hundred bytes. An unbounded buffer would let
 * a misbehaving or substituted executable exhaust the extension host's heap, so
 * each stream stops accumulating here. On overflow the *own* child handle this
 * function created is terminated and the request fails with a fixed diagnostic;
 * no buffer fragment is reported.
 */
export const MAX_OUTPUT_BYTES = 1024 * 1024;

function spawnPlan(request: CliRequest, plan: CliLaunchPlan): Promise<CliResult> {
  return new Promise<CliResult>((resolveResult, reject) => {
    let child;
    try {
      child = spawn(plan.executable, [...plan.argv, ...request.argv], {
        env: { ...request.env, ...plan.env },
        // Never a shell: a person-selected home must not be reparsed as syntax.
        shell: false,
        windowsHide: true,
        windowsVerbatimArguments: false,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch {
      reject(localHostError("AMBLE_LOCAL_HOST_CLI_MISSING", { operation: request.verb }));
      return;
    }
    let stdout = "";
    let stderr = "";
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let timedOut = false;
    let outputExceeded = false;
    let settled = false;
    // Only this handle is ever signalled. A PID reported by the CLI's own
    // payload is data, never a signal target: this module has no kill-by-pid path.
    const terminateOwnChild = () => {
      child.kill();
    };
    const settle = (result: CliResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveResult(result);
    };
    const append = (stream: "stdout" | "stderr", chunk: Buffer): boolean => {
      if (outputExceeded) return false;
      const size = chunk.length;
      if (stream === "stdout") {
        if (stdoutBytes + size > MAX_OUTPUT_BYTES) {
          outputExceeded = true;
          return false;
        }
        stdoutBytes += size;
        stdout += chunk.toString("utf8");
        return true;
      }
      if (stderrBytes + size > MAX_OUTPUT_BYTES) {
        outputExceeded = true;
        return false;
      }
      stderrBytes += size;
      stderr += chunk.toString("utf8");
      return true;
    };
    child.stdout?.on("data", (chunk: Buffer) => {
      if (!append("stdout", chunk)) terminateOwnChild();
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      if (!append("stderr", chunk)) terminateOwnChild();
    });
    const timer = setTimeout(() => {
      timedOut = true;
      terminateOwnChild();
    }, request.timeoutMs);
    timer.unref?.();
    child.on("error", () => {
      settle({ exitCode: null, stdout, stderr, timedOut, outputExceeded });
    });
    child.on("close", (exitCode) => {
      settle({ exitCode, stdout, stderr, timedOut, outputExceeded });
    });
  });
}

/** Filesystem probe that never throws, used by the default composition. */
export const existsProbe: FileProbe = (path) => {
  try {
    return existsSync(path);
  } catch {
    return false;
  }
};
