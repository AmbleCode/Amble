// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import nodeFs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

export interface AtomicWriteOptions {
  /** Synchronous owner fence, rechecked immediately before publication. */
  assertCurrent?(): void;
}

export interface AtomicFileHandle {
  writeFile: (data: string | Uint8Array, options?: BufferEncoding | null) => Promise<void>;
  sync: () => Promise<void>;
  close: () => Promise<void>;
}

export interface AtomicFileRuntime {
  platform: NodeJS.Platform;
  open: (filePath: string, flags: string) => Promise<AtomicFileHandle>;
  rename: (source: string, destination: string) => Promise<void>;
  rm: (filePath: string, options: { force: boolean }) => Promise<void>;
  now: () => number;
  sleep: (milliseconds: number) => Promise<void>;
}

// Each operation looks up the fs function when it runs, so a test that spies on `fs` after this
// module loaded still intercepts the write.
const runtime: AtomicFileRuntime = {
  platform: process.platform,
  open: (filePath, flags) => fs.open(filePath, flags),
  rename: (source, destination) => fs.rename(source, destination),
  rm: (filePath, options) => fs.rm(filePath, options),
  now: () => performance.now(),
  sleep,
};

const GUARDED_RENAME_RETRY_DELAYS_MS = [10, 25, 50, 100, 200];

function sleepSync(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

// The guarded path publishes synchronously so the owner fence and the rename cannot be
// separated. The fence is rechecked before every retry.
function renameGuarded(tempPath: string, filePath: string, assertCurrent: () => void): void {
  for (let attempt = 0; ; attempt++) {
    try {
      nodeFs.renameSync(tempPath, filePath);
      return;
    } catch (error) {
      const delay = GUARDED_RENAME_RETRY_DELAYS_MS[attempt];
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (
        delay === undefined ||
        process.platform !== "win32" ||
        !["EPERM", "EBUSY", "EACCES"].includes(String(code))
      )
        throw error;
      sleepSync(delay);
      assertCurrent();
    }
  }
}

function splitThird(third: Partial<AtomicFileRuntime> | AtomicWriteOptions | undefined): {
  operations: AtomicFileRuntime;
  options?: AtomicWriteOptions;
} {
  if (!third || third === runtime) return { operations: runtime };
  if ("assertCurrent" in third) return { operations: runtime, options: third };
  return { operations: { ...runtime, ...(third as Partial<AtomicFileRuntime>) } };
}

async function writeHandlePayload(
  handle: AtomicFileHandle,
  data: string | NodeJS.ArrayBufferView,
): Promise<void> {
  if (typeof data === "string") {
    await handle.writeFile(data, "utf8");
    return;
  }
  const bytes =
    data instanceof Uint8Array
      ? data
      : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  await handle.writeFile(bytes);
}

export async function writeFileAtomic(
  filePath: string,
  data: string | NodeJS.ArrayBufferView,
  third?: Partial<AtomicFileRuntime> | AtomicWriteOptions,
): Promise<void> {
  const { operations: resolved, options } = splitThird(third);
  options?.assertCurrent?.();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.${randomUUID()}.tmp`,
  );
  let handle: AtomicFileHandle | null = null;
  let flushed = false;
  try {
    try {
      options?.assertCurrent?.();
      handle = await resolved.open(tempPath, "w");
      options?.assertCurrent?.();
      await writeHandlePayload(handle, data);
      // Rename is atomic for readers, but does not flush cached file contents.
      // Persist the replacement before retiring the previous saved record.
      await handle.sync();
      flushed = true;
    } finally {
      if (handle) {
        if (flushed) {
          await handle.close();
        } else {
          // Closing must not replace the failed write or admission.
          await handle.close().catch(() => undefined);
        }
      }
    }
    options?.assertCurrent?.();
    if (options?.assertCurrent) renameGuarded(tempPath, filePath, options.assertCurrent);
    else await replaceFile(tempPath, filePath, resolved);
  } catch (error) {
    // Preserve the original admission or IO error if cleanup fails.
    await resolved.rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

export type WindowsRenameRuntime = Pick<AtomicFileRuntime, "platform" | "rename" | "now" | "sleep">;

export async function renameWithWindowsRetry(
  source: string,
  destination: string,
  operations: Partial<WindowsRenameRuntime> = runtime,
): Promise<void> {
  const resolved: WindowsRenameRuntime =
    operations === runtime ? runtime : { ...runtime, ...operations };
  await replaceFile(source, destination, resolved);
}

async function replaceFile(
  source: string,
  destination: string,
  operations: WindowsRenameRuntime,
): Promise<void> {
  // Windows readers/scanners can briefly deny replacement. Yield with backoff,
  // but keep interactive persistence failures bounded to a one-second retry budget.
  const deadline = operations.now() + 1000;
  let delay = 10;
  for (;;) {
    try {
      await operations.rename(source, destination);
      return;
    } catch (error) {
      if (
        operations.platform !== "win32" ||
        !(error instanceof Error) ||
        !("code" in error) ||
        !["EPERM", "EACCES", "EBUSY"].includes(String(error.code))
      ) {
        throw error;
      }
      const remaining = deadline - operations.now();
      if (remaining <= 0) throw error;
      await operations.sleep(Math.min(delay, remaining));
      if (operations.now() >= deadline) throw error;
      delay = Math.min(delay * 2, 100);
    }
  }
}

export async function writeJsonFileAtomic(
  filePath: string,
  value: unknown,
  third?: Partial<AtomicFileRuntime> | AtomicWriteOptions,
): Promise<void> {
  await writeFileAtomic(filePath, JSON.stringify(value, null, 2), third);
}
