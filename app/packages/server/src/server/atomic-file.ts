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

interface AtomicFileRuntime {
  platform: NodeJS.Platform;
  rename: (source: string, destination: string) => Promise<void>;
  now: () => number;
  sleep: (milliseconds: number) => Promise<void>;
}

const runtime: AtomicFileRuntime = {
  platform: process.platform,
  rename: fs.rename,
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

function splitThird(third: AtomicFileRuntime | AtomicWriteOptions | undefined): {
  operations: AtomicFileRuntime;
  options?: AtomicWriteOptions;
} {
  if (third && "rename" in third) return { operations: third };
  return { operations: runtime, options: third };
}

export async function writeFileAtomic(
  filePath: string,
  data: string | NodeJS.ArrayBufferView,
  third?: AtomicFileRuntime | AtomicWriteOptions,
): Promise<void> {
  const { operations, options } = splitThird(third);
  options?.assertCurrent?.();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.${randomUUID()}.tmp`,
  );
  let created = false;
  try {
    options?.assertCurrent?.();
    const file = await fs.open(tempPath, "wx");
    created = true;
    try {
      options?.assertCurrent?.();
      const contents =
        typeof data === "string"
          ? data
          : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      await file.writeFile(contents, "utf8");
      // Rename is atomic for readers, but does not flush cached file contents.
      // Persist the replacement before retiring the previous saved record.
      await file.sync();
    } catch (error) {
      // Closing the owned handle must not replace the failed write or admission.
      try {
        await file.close();
      } catch {
        /* original error wins */
      }
      throw error;
    }
    await file.close();
    options?.assertCurrent?.();
    if (options?.assertCurrent) renameGuarded(tempPath, filePath, options.assertCurrent);
    else await replaceFile(tempPath, filePath, operations);
  } catch (error) {
    if (created) {
      if (options?.assertCurrent) {
        // Preserve the original guarded admission or IO error if cleanup fails.
        try {
          await fs.rm(tempPath, { force: true });
        } catch {
          /* original error wins */
        }
      } else await fs.rm(tempPath, { force: true });
    }
    throw error;
  }
}

async function replaceFile(
  source: string,
  destination: string,
  operations: AtomicFileRuntime,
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
  third?: AtomicFileRuntime | AtomicWriteOptions,
): Promise<void> {
  await writeFileAtomic(filePath, JSON.stringify(value, null, 2), third);
}
