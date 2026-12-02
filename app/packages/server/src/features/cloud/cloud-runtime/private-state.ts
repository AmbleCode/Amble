import { constants, type Stats } from "node:fs";
import { mkdir, open, rename, lstat, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

function isBoundedRegularStateFile(info: Stats, maximum: number): boolean {
  return !(!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size > maximum);
}

/** Private regular files only; bounded reads and fsynced atomic replacement. */
export async function readRuntimeState(file: string, maximum: number): Promise<unknown> {
  const before = await lstat(file);
  if (!isBoundedRegularStateFile(before, maximum)) throw new Error("CLOUD_RUNTIME_STORAGE_INVALID");
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const info = await handle.stat();
    if (
      !info.isFile() ||
      info.nlink !== 1 ||
      info.size > maximum ||
      info.ino !== before.ino ||
      info.dev !== before.dev
    )
      throw new Error("CLOUD_RUNTIME_STORAGE_INVALID");
    const bytes = Buffer.alloc(maximum + 1);
    let length = 0;
    while (length < bytes.length) {
      const next = await handle.read(bytes, length, bytes.length - length, length);
      if (next.bytesRead === 0) break;
      length += next.bytesRead;
    }
    const after = await handle.stat();
    const current = await lstat(file);
    if (
      length > maximum ||
      length !== info.size ||
      after.size !== info.size ||
      after.mtimeMs !== info.mtimeMs ||
      after.nlink !== 1 ||
      current.isSymbolicLink() ||
      current.ino !== info.ino ||
      current.dev !== info.dev
    )
      throw new Error("CLOUD_RUNTIME_STORAGE_INVALID");
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length)));
  } finally {
    await handle.close();
  }
}

export async function writeRuntimeState(
  file: string,
  value: unknown,
  maximum: number,
): Promise<void> {
  const serialized = JSON.stringify(value);
  if (Buffer.byteLength(serialized) > maximum) throw new Error("CLOUD_RUNTIME_STORAGE_LIMIT");
  const directory = path.dirname(file);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const info = await lstat(directory);
  if (!info.isDirectory() || info.isSymbolicLink())
    throw new Error("CLOUD_RUNTIME_STORAGE_INVALID");
  const check = async () => {
    try {
      const target = await lstat(file);
      if (!target.isFile() || target.isSymbolicLink() || target.nlink !== 1)
        throw new Error("CLOUD_RUNTIME_STORAGE_INVALID");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  };
  await check();
  const temporary = path.join(directory, `.${path.basename(file)}.${randomUUID()}.tmp`);
  try {
    const handle = await open(temporary, "wx", 0o600);
    try {
      await handle.writeFile(serialized);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await check();
    await rename(temporary, file);
    if (process.platform !== "win32") {
      const parent = await open(directory, constants.O_RDONLY);
      try {
        await parent.sync();
      } finally {
        await parent.close();
      }
    }
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}
