import { constants } from "node:fs";
import { mkdtemp, open, realpath, rm } from "node:fs/promises";
import path from "node:path";
import { runNativeCommand } from "./command.js";

const MAX_PNG_BYTES = 4 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export interface IosCaptureSystemOptions {
  scratchRoot: string;
  env: NodeJS.ProcessEnv;
  runCommand?: typeof runNativeCommand;
  platform?: NodeJS.Platform;
}

const INVALID = "IOS_CAPTURE_SYSTEM_INVALID";
const FAILED = "IOS_CAPTURE_SYSTEM_FAILED";
const CANCELED = "IOS_CAPTURE_SYSTEM_CANCELED";
const CLEANUP = "IOS_CAPTURE_SYSTEM_CLEANUP_FAILED";

function validUuid(value: string): void {
  if (!UUID.test(value)) throw new Error(INVALID);
}

async function readOwnedFrame(
  handle: Awaited<ReturnType<typeof open>>,
  signal: AbortSignal,
): Promise<Uint8Array | undefined> {
  const metadata = await handle.stat();
  if (!metadata.isFile() || metadata.size > MAX_PNG_BYTES) return undefined;
  const bytes = new Uint8Array(MAX_PNG_BYTES + 1);
  let offset = 0;
  while (offset < bytes.byteLength) {
    const read = await handle.read(bytes, offset, bytes.byteLength - offset, offset);
    if (read.bytesRead === 0) break;
    offset += read.bytesRead;
  }
  if (signal.aborted || offset > MAX_PNG_BYTES) return undefined;
  return bytes.slice(0, offset);
}

/** Uses a host-owned scratch file because simctl writes '-' as a literal filename. */
export async function createSystemIosCaptureOperations(options: IosCaptureSystemOptions) {
  const { scratchRoot, runCommand: injectedRunCommand, platform = process.platform } = options;
  const env = { ...options.env };
  if (platform !== "darwin" || !path.isAbsolute(scratchRoot)) throw new Error(INVALID);
  let root: string;
  try {
    root = await realpath(scratchRoot);
  } catch {
    throw new Error(INVALID);
  }
  const runCommand = (injectedRunCommand ?? runNativeCommand).bind(null);
  return {
    async screenshot(simulatorId: string, request: { signal: AbortSignal; timeoutMs: number }) {
      const { signal, timeoutMs } = request;
      validUuid(simulatorId);
      if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000)
        throw new Error(INVALID);
      if (signal.aborted) throw new Error(CANCELED);
      let directory: string;
      try {
        directory = await mkdtemp(path.join(root, "amble-ios-capture-"));
      } catch {
        throw new Error(FAILED);
      }
      const framePath = path.join(directory, "frame.png");
      let handle: Awaited<ReturnType<typeof open>> | undefined;
      let cleanupError = false;
      let result: { exitCode: number; bytes: Uint8Array } | undefined;
      let operationError: Error | undefined;
      try {
        const command = await runCommand(
          "xcrun",
          ["simctl", "io", simulatorId, "screenshot", "--type=png", framePath],
          { cwd: directory, env: { ...env }, signal, timeoutMs, maxOutputBytes: 64 * 1024 },
        );
        if (signal.aborted) throw new Error(CANCELED);
        if (command.exitCode !== 0)
          result = { exitCode: command.exitCode, bytes: new Uint8Array() };
        if (result) {
          // The command failed; cleanup still runs below.
        } else {
          handle = await open(framePath, constants.O_RDONLY | constants.O_NOFOLLOW);
          const bytes = await readOwnedFrame(handle, signal);
          result = bytes ? { exitCode: 0, bytes } : { exitCode: 1, bytes: new Uint8Array() };
        }
      } catch {
        operationError = new Error(signal.aborted ? CANCELED : FAILED);
      } finally {
        if (handle) {
          try {
            await handle.close();
          } catch {
            cleanupError = true;
          }
        }
        try {
          await rm(directory, { recursive: true, force: true });
        } catch {
          cleanupError = true;
        }
      }
      if (cleanupError) throw new Error(CLEANUP);
      if (operationError) throw operationError;
      return result!;
    },
  };
}
