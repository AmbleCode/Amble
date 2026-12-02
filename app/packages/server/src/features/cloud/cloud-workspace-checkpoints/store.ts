import { constants, type Stats } from "node:fs";
import { lstat, mkdir, open, opendir, realpath, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { CheckpointBundle, CheckpointStore, CheckpointSyncReceipt } from "./types.js";
import {
  CHECKPOINT_CODES,
  CHECKPOINT_LIMITS,
  CloudCheckpointError,
  assertRevision,
  fail,
  isRecord,
  scopeKey,
  validateCheckpointBundle,
} from "./validation.js";

/** Host-private content addressed files; construction performs no I/O. */
export function createFileCheckpointStore(options: {
  directory: string;
  maxStoredBytes?: number;
  maxCheckpoints?: number;
}): CheckpointStore {
  if (!path.isAbsolute(options.directory)) fail(CHECKPOINT_CODES.INVALID);
  const directory = path.resolve(options.directory);
  const maxStoredBytes = options.maxStoredBytes ?? 256 * 1024 * 1024;
  const maxCheckpoints = options.maxCheckpoints ?? 256;
  if (
    !Number.isSafeInteger(maxStoredBytes) ||
    maxStoredBytes < 1024 ||
    !Number.isSafeInteger(maxCheckpoints) ||
    maxCheckpoints < 1 ||
    maxCheckpoints > 10000
  )
    fail(CHECKPOINT_CODES.INVALID);
  let writing: Promise<unknown> = Promise.resolve();
  const samePath = (a: string, b: string) =>
    process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
  const ready = async () => {
    try {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const stat = await lstat(directory);
      if (
        !stat.isDirectory() ||
        stat.isSymbolicLink() ||
        !samePath(await realpath(directory), directory)
      )
        fail(CHECKPOINT_CODES.DENIED);
    } catch {
      fail(CHECKPOINT_CODES.DENIED);
    }
  };
  const read = async (name: string, limit: number): Promise<unknown | null> => {
    await ready();
    const target = path.join(directory, name);
    try {
      const stat = await lstat(target);
      if (!regularCheckpointFile(stat) || stat.size > limit) fail(CHECKPOINT_CODES.TAMPERED);
      const file = await open(
        target,
        constants.O_RDONLY | (process.platform === "win32" ? 0 : constants.O_NOFOLLOW),
      );
      try {
        const before = await file.stat();
        if (!before.isFile() || before.nlink !== 1 || before.size > limit)
          fail(CHECKPOINT_CODES.TAMPERED);
        const data = Buffer.alloc(before.size + 1);
        let count = 0;
        while (count < data.byteLength) {
          const result = await file.read(data, count, data.byteLength - count, count);
          if (!result.bytesRead) break;
          count += result.bytesRead;
        }
        const after = await file.stat();
        if (count !== before.size || before.size !== after.size || before.mtimeMs !== after.mtimeMs)
          fail(CHECKPOINT_CODES.TAMPERED);
        return JSON.parse(data.subarray(0, count).toString("utf8"));
      } finally {
        await file.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      fail(CHECKPOINT_CODES.TAMPERED);
    }
  };
  const writeOne = async (name: string, value: unknown) => {
    await ready();
    const target = path.join(directory, name);
    const temporary = path.join(directory, `.checkpoint-${randomUUID()}.tmp`);
    try {
      const existing = await lstat(target).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return null;
        throw error;
      });
      if (existing && !regularCheckpointFile(existing)) fail(CHECKPOINT_CODES.DENIED);
      const encoded = JSON.stringify(value);
      let totalBytes = 0;
      let checkpoints = 0;
      let entries = 0;
      const directoryEntries = await opendir(directory);
      for await (const entry of directoryEntries) {
        if (++entries > maxCheckpoints * 2 + 32) fail(CHECKPOINT_CODES.STORAGE_LIMIT);
        if (!entry.name.endsWith(".json")) continue;
        const stat = await lstat(path.join(directory, entry.name));
        if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
          fail(CHECKPOINT_CODES.DENIED);
        totalBytes += stat.size;
        if (/^[a-f0-9]{64}\.json$/u.test(entry.name)) checkpoints++;
      }
      if (
        totalBytes - (existing?.size ?? 0) + Buffer.byteLength(encoded) > maxStoredBytes ||
        (!existing && /^[a-f0-9]{64}\.json$/u.test(name) && checkpoints >= maxCheckpoints)
      )
        fail(CHECKPOINT_CODES.STORAGE_LIMIT);
      const file = await open(temporary, "wx", 0o600);
      try {
        await file.writeFile(encoded);
        await file.sync();
      } finally {
        await file.close();
      }
      await ready();
      await rename(temporary, target);
      if (process.platform !== "win32") {
        const folder = await open(directory, "r");
        try {
          await folder.sync();
        } finally {
          await folder.close();
        }
      }
    } catch (error) {
      if (error instanceof CloudCheckpointError) throw error;
      fail(CHECKPOINT_CODES.UNAVAILABLE);
    } finally {
      await unlink(temporary).catch(() => undefined);
    }
  };
  const write = (name: string, value: unknown) => {
    const next = writing.catch(() => undefined).then(() => writeOne(name, value));
    writing = next;
    return next;
  };
  const receiptOf = (value: unknown): CheckpointSyncReceipt => {
    if (
      !isRecord(value) ||
      typeof value.syncedAt !== "string" ||
      value.syncedAt.length > 40 ||
      !Number.isFinite(Date.parse(value.syncedAt))
    )
      fail(CHECKPOINT_CODES.TAMPERED);
    assertRevision(value.revision);
    return Object.freeze({ revision: value.revision, syncedAt: value.syncedAt });
  };
  return {
    async put(bundle) {
      const validated = validateCheckpointBundle(bundle);
      await write(`${validated.revision}.json`, validated);
    },
    async get(revision) {
      assertRevision(revision);
      const value = await read(`${revision}.json`, CHECKPOINT_LIMITS.storedBytes);
      if (value === null) return null;
      const bundle = validateCheckpointBundle(value as CheckpointBundle);
      if (bundle.revision !== revision) fail(CHECKPOINT_CODES.TAMPERED);
      return bundle;
    },
    async getSync(scope) {
      const value = await read(`sync-${scopeKey(scope)}.json`, 1024);
      return value === null ? null : receiptOf(value);
    },
    async setSync(scope, receipt) {
      await write(`sync-${scopeKey(scope)}.json`, receiptOf(receipt));
    },
  };
}

function regularCheckpointFile(info: Stats): boolean {
  return info.isFile() && !info.isSymbolicLink() && info.nlink === 1;
}
