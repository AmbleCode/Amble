import { NATIVE_PREVIEW_MAX_FRAME_BYTES } from "@getpaseo/protocol/native-preview";
import type { NativeCommandResult } from "./types.js";
import { spawnOwnedPipedProcess, type OwnedPipedProcess } from "../../../utils/project-process.js";

export type NativeCommandErrorCode =
  | "NATIVE_COMMAND_INVALID"
  | "NATIVE_COMMAND_CANCELLED"
  | "NATIVE_COMMAND_TIMEOUT"
  | "NATIVE_COMMAND_OUTPUT_LIMIT"
  | "NATIVE_COMMAND_FAILED"
  | "NATIVE_COMMAND_CLEANUP_FAILED";

export class NativeCommandError extends Error {
  constructor(readonly code: NativeCommandErrorCode) {
    super(code);
    this.name = "NativeCommandError";
  }
}

export interface NativeCommandOptions {
  cwd: string;
  /** Explicit host-approved environment. Never collect environment from a request. */
  env: NodeJS.ProcessEnv;
  signal: AbortSignal;
  timeoutMs: number;
  maxOutputBytes?: number;
  /** A compiler may print any amount: past the limit, stop keeping it instead of failing. */
  discardExcessOutput?: boolean;
  /** Internal bounded parser input. Observers cannot affect process ownership. */
  onOutput?(output: { stream: "stdout" | "stderr"; chunk: Uint8Array }): void;
}

/** One command using the existing process-tree owner, with an awaited cleanup barrier. */
export async function runNativeCommand(
  executable: string,
  args: readonly string[],
  options: NativeCommandOptions,
  spawn: typeof spawnOwnedPipedProcess = spawnOwnedPipedProcess,
): Promise<NativeCommandResult> {
  const result = await runNativeBinaryCommand(executable, args, options, spawn);
  return { ...result, stdout: Buffer.from(result.stdout).toString("utf8") };
}

export interface NativeBinaryCommandResult {
  exitCode: number;
  stdout: Uint8Array;
  stderr: string;
}

function validateNativeCommand(
  executable: string,
  args: readonly string[],
  options: NativeCommandOptions,
  limit: number,
): void {
  // Windows executes project wrappers through cmd.exe. Reject expansion/control
  // characters before passing them to the process owner; ordinary argv quoting
  // alone cannot prevent cmd percent expansion inside quoted paths.
  const unsafeBatch =
    /\.(?:bat|cmd)$/iu.test(executable) &&
    [executable, ...args].some((value) => /[&|<>^%!"\r\n]/u.test(value));
  if (
    unsafeBatch ||
    !Number.isSafeInteger(options.timeoutMs) ||
    options.timeoutMs < 1 ||
    options.timeoutMs > 30 * 60_000 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > NATIVE_PREVIEW_MAX_FRAME_BYTES ||
    !executable ||
    executable.includes("\0") ||
    args.length > 128 ||
    args.some((arg) => arg.length > 4096 || arg.includes("\0"))
  )
    throw new NativeCommandError("NATIVE_COMMAND_INVALID");
}

export async function runNativeBinaryCommand(
  executable: string,
  args: readonly string[],
  options: NativeCommandOptions,
  spawn: typeof spawnOwnedPipedProcess = spawnOwnedPipedProcess,
): Promise<NativeBinaryCommandResult> {
  const limit = options.maxOutputBytes ?? 256 * 1024;
  validateNativeCommand(executable, args, options, limit);
  if (options.signal.aborted) throw new NativeCommandError("NATIVE_COMMAND_CANCELLED");

  let child: OwnedPipedProcess;
  try {
    child = spawn(executable, args, { cwd: options.cwd, env: { ...options.env } });
  } catch {
    throw new NativeCommandError("NATIVE_COMMAND_FAILED");
  }
  let failure: NativeCommandErrorCode | undefined;
  let count = 0;
  const stdout: Buffer[] = [];
  const stderr: Buffer[] = [];
  let complete!: (exitCode: number) => void;
  const completion = new Promise<number>((resolve) => {
    complete = resolve;
  });
  let finishFailure!: () => void;
  const failed = new Promise<void>((resolve) => {
    finishFailure = resolve;
  });
  const fail = (code: NativeCommandErrorCode) => {
    failure ??= code;
    complete(1);
    finishFailure();
  };
  const append =
    (destination: Buffer[], stream: "stdout" | "stderr") => (chunk: Buffer | string) => {
      if (failure) return;
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      count += bytes.byteLength;
      if (count > limit && !options.discardExcessOutput) {
        fail("NATIVE_COMMAND_OUTPUT_LIMIT");
        return;
      }
      if (count <= limit) destination.push(Buffer.from(bytes));
      try {
        options.onOutput?.({ stream, chunk: Uint8Array.from(bytes) });
      } catch {
        // Observations never change command results, cancellation or cleanup.
      }
    };
  const onStdout = append(stdout, "stdout");
  const onStderr = append(stderr, "stderr");
  const onExit = (code: number | null) => complete(code ?? 1);
  const onError = () => fail("NATIVE_COMMAND_FAILED");
  const onAbort = () => fail("NATIVE_COMMAND_CANCELLED");
  const drains = [child.stdout, child.stderr].map((stream) => {
    let finish!: () => void;
    const done = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const error = () => {
      fail("NATIVE_COMMAND_FAILED");
      finish();
    };
    stream.once("end", finish);
    stream.once("error", error);
    if (stream.readableEnded) finish();
    return {
      done,
      dispose() {
        stream.off("end", finish);
        stream.off("error", error);
      },
    };
  });
  child.stdout.on("data", onStdout);
  child.stderr.on("data", onStderr);
  child.on("exit", onExit);
  child.on("error", onError);
  options.signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => fail("NATIVE_COMMAND_TIMEOUT"), options.timeoutMs);
  if (options.signal.aborted) onAbort();
  if (child.exitCode !== null || child.signalCode !== null) onExit(child.exitCode);
  try {
    const exitCode = await completion;
    // Even normal exit may leave Gradle or another descendant alive. Never report
    // success until the retained process owner confirms its tree is stopped.
    try {
      await child.stop();
    } catch {
      throw new NativeCommandError("NATIVE_COMMAND_CLEANUP_FAILED");
    }
    // Process exit can precede the final pipe chunks. Keep the same deadline and
    // cancellation bound until both streams have drained after tree cleanup.
    await Promise.race([Promise.all(drains.map((drain) => drain.done)), failed]);
    if (failure) throw new NativeCommandError(failure);
    return {
      exitCode,
      stdout: Buffer.concat(stdout),
      stderr: Buffer.concat(stderr).toString("utf8"),
    };
  } finally {
    clearTimeout(timer);
    options.signal.removeEventListener("abort", onAbort);
    child.stdout.off("data", onStdout);
    child.stderr.off("data", onStderr);
    child.off("exit", onExit);
    child.off("error", onError);
    for (const drain of drains) drain.dispose();
  }
}
