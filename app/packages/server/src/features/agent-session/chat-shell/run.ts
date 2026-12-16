// The shell choice and the PowerShell encoding are adapted from Shell Yeah
// (stevecastaneda/paseo-plugins, shell-yeah/server/shells.ts and proc.ts at 6e67f40a),
// MIT License, Copyright (c) 2026 Steve Castaneda. See legal/licenses/shell-yeah-6e67f40-MIT.txt.
import { constants } from "node:fs";
import { access } from "node:fs/promises";
import { basename, win32 } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { spawnProcess } from "../../../utils/spawn.js";
import { terminateWithTreeKill } from "../../../utils/tree-kill.js";

export interface ShellRunResult {
  output: string;
  exitCode: number | null;
  truncated: boolean;
  timedOut: boolean;
}

export interface ShellRunOptions {
  command: string;
  cwd: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxOutputChars?: number;
}

const TIMEOUT_MS = 120_000;
const MAX_OUTPUT_CHARS = 64_000;
/** A background job can hold the pipes open after the shell exits. */
const EXIT_FLUSH_MS = 500;
const SHELLS = new Set(["zsh", "bash", "sh", "dash", "ksh", "fish"]);

async function runnable(file: string, mode: number): Promise<boolean> {
  try {
    await access(file, mode);
    return true;
  } catch {
    return false;
  }
}

async function pickPowerShell(env: NodeJS.ProcessEnv): Promise<string> {
  for (const dir of (env.PATH ?? env.Path ?? "").split(";").filter(Boolean)) {
    const pwsh = win32.join(dir, "pwsh.exe");
    if (await runnable(pwsh, constants.F_OK)) return pwsh;
  }
  return win32.join(
    env.SystemRoot ?? "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
}

/** Base64 UTF-16, so no quote in the command can be misread on the way to PowerShell. */
export function encodePowerShell(command: string): string {
  const script = [
    "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
    "$OutputEncoding = [Console]::OutputEncoding",
    "$ProgressPreference = 'SilentlyContinue'",
    command,
    "if (-not $?) { if ($LASTEXITCODE) { exit $LASTEXITCODE }; exit 1 }",
  ].join("\n");
  return Buffer.from(script, "utf16le").toString("base64");
}

async function pickPosixShell(env: NodeJS.ProcessEnv): Promise<string> {
  const preferred = env.SHELL && SHELLS.has(basename(env.SHELL)) ? env.SHELL : null;
  for (const candidate of [preferred, "/bin/bash"]) {
    if (candidate && (await runnable(candidate, constants.X_OK))) return candidate;
  }
  return "/bin/sh";
}

export async function shellCommand(
  env: NodeJS.ProcessEnv,
  command: string,
  platform: NodeJS.Platform = process.platform,
): Promise<{ file: string; args: string[] }> {
  if (platform === "win32")
    return {
      file: await pickPowerShell(env),
      args: [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-EncodedCommand",
        encodePowerShell(command),
      ],
    };
  return { file: await pickPosixShell(env), args: ["-c", command] };
}

/**
 * Runs one command without a terminal or stdin and returns what it printed. It always settles:
 * the time limit, or the caller's signal, ends the command and everything it started.
 */
export async function runShellCommand(options: ShellRunOptions): Promise<ShellRunResult> {
  const limit = options.maxOutputChars ?? MAX_OUTPUT_CHARS;
  const { file, args } = await shellCommand(process.env, options.command);
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new Error("The command was cancelled."));
      return;
    }
    const child = spawnProcess(file, args, {
      cwd: options.cwd,
      stdio: ["ignore", "pipe", "pipe"],
      // Its own process group on macOS and Linux, so stopping it reaches what it started.
      detached: process.platform !== "win32",
      windowsHide: true,
    });
    let output = "";
    let truncated = false;
    let timedOut = false;
    let settled = false;
    let flush: NodeJS.Timeout | undefined;
    const keep = (text: string) => {
      output += text;
      if (output.length > limit) {
        output = output.slice(-limit);
        truncated = true;
      }
    };
    const stop = () => {
      if (process.platform !== "win32" && child.pid) {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {
          // The group is already gone.
        }
      }
      void terminateWithTreeKill(child, { gracefulTimeoutMs: 500, forceTimeoutMs: 500 });
    };
    const settle = (exitCode: number | null, error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(flush);
      options.signal?.removeEventListener("abort", stop);
      child.stdout?.destroy();
      child.stderr?.destroy();
      if (error) reject(error);
      else resolve({ output, exitCode: timedOut ? null : exitCode, truncated, timedOut });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      stop();
      // Settle even if the process refuses to report its end.
      flush = setTimeout(() => settle(null), 3_000);
    }, options.timeoutMs ?? TIMEOUT_MS);
    options.signal?.addEventListener("abort", stop, { once: true });
    for (const stream of [child.stdout, child.stderr]) {
      const decoder = new StringDecoder("utf8");
      stream?.on("data", (chunk: Buffer) => keep(decoder.write(chunk)));
    }
    child.once("error", (error) => settle(null, error));
    child.once("close", (code) => settle(code));
    child.once("exit", (code) => {
      clearTimeout(flush);
      flush = setTimeout(() => settle(code), EXIT_FLUSH_MS);
    });
  });
}
