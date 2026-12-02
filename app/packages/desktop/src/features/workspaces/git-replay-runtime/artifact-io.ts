import { constants, type BigIntStats } from "node:fs";
import { lstat, open, realpath, type FileHandle } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

export const PHYSICAL_LIMIT = 512 * 1024 * 1024;
export const ENTRY_LIMIT = 64 * 1024;
const IO_DEADLINE_MS = 15_000;

function revision(value: BigIntStats): string {
  return [
    value.dev,
    value.ino,
    value.size,
    value.mtimeNs,
    value.ctimeNs,
    value.birthtimeNs,
    value.mode,
  ].join(":");
}

export function assertLive(signal: AbortSignal): void {
  if (signal.aborted) throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
}

function validPath(file: string): void {
  if (!path.isAbsolute(file) || file.includes("\0") || /[\r\n]/.test(file)) {
    throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
  }
}

/** Drain every opened handle; a close failure takes precedence over copy failure. */
async function closeArtifactHandles(input: FileHandle, output?: FileHandle): Promise<void> {
  const closed = await Promise.allSettled([input.close(), ...(output ? [output.close()] : [])]);
  if (closed.some((result) => result.status === "rejected"))
    throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
}

/** No-follow source snapshot used to bind the official fuse reader to exact bytes. */
export async function copyPinnedArtifact(
  source: string,
  destination: string,
  expectedHash: string,
  signal: AbortSignal,
): Promise<void> {
  validPath(source);
  validPath(destination);
  assertLive(signal);
  const deadline = performance.now() + IO_DEADLINE_MS;
  const before = await lstat(source, { bigint: true });
  if (
    !before.isFile() ||
    before.isSymbolicLink() ||
    before.size > BigInt(PHYSICAL_LIMIT) ||
    (await realpath(source)) !== path.resolve(source)
  ) {
    throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
  }
  const input = await open(source, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  let output: FileHandle | undefined;
  try {
    if (revision(await input.stat({ bigint: true })) !== revision(before)) {
      throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
    }
    output = await open(destination, "wx", 0o600);
    const hash = createHash("sha256");
    const buffer = Buffer.alloc(64 * 1024);
    let offset = 0;
    for (;;) {
      assertLive(signal);
      if (performance.now() > deadline) throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
      const read = await input.read(buffer, 0, buffer.length, offset);
      if (!read.bytesRead) break;
      offset += read.bytesRead;
      if (offset > PHYSICAL_LIMIT) throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
      hash.update(buffer.subarray(0, read.bytesRead));
      let written = 0;
      while (written < read.bytesRead) {
        assertLive(signal);
        const result = await output.write(buffer, written, read.bytesRead - written);
        if (!result.bytesWritten) throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
        written += result.bytesWritten;
      }
    }
    if (
      hash.digest("hex") !== expectedHash ||
      revision(await input.stat({ bigint: true })) !== revision(before) ||
      revision(await lstat(source, { bigint: true })) !== revision(before) ||
      (await realpath(source)) !== path.resolve(source)
    ) {
      throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
    }
    assertLive(signal);
  } finally {
    await closeArtifactHandles(input, output);
  }
}

/** Electron's archive-aware fs reads only the fixed bounded logical entry. */
export async function logicalEntryHash(file: string, signal: AbortSignal): Promise<string> {
  validPath(file);
  assertLive(signal);
  const deadline = performance.now() + IO_DEADLINE_MS;
  const stats = await lstat(file);
  if (
    !stats.isFile() ||
    stats.isSymbolicLink() ||
    stats.size > ENTRY_LIMIT ||
    (await realpath(file)) !== path.resolve(file)
  ) {
    throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
  }
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const hash = createHash("sha256");
    const buffer = Buffer.alloc(8 * 1024);
    let offset = 0;
    for (;;) {
      assertLive(signal);
      if (performance.now() > deadline) throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
      const read = await handle.read(buffer, 0, buffer.length, offset);
      if (!read.bytesRead) break;
      offset += read.bytesRead;
      if (offset > ENTRY_LIMIT) throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
      hash.update(buffer.subarray(0, read.bytesRead));
    }
    assertLive(signal);
    return hash.digest("hex");
  } finally {
    await handle.close();
  }
}

/** Refuse absent/ambiguous/truncated wire framing within one verified image slice. */
export async function singleSnapshotSentinel(
  file: string,
  sentinel: string,
  signal: AbortSignal,
): Promise<boolean> {
  assertLive(signal);
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const marker = Buffer.from(sentinel);
    const buffer = Buffer.alloc(64 * 1024);
    let tail = Buffer.alloc(0);
    let count = 0;
    let wireOffset: number | undefined;
    let offset = 0;
    const deadline = performance.now() + IO_DEADLINE_MS;
    for (;;) {
      assertLive(signal);
      if (performance.now() > deadline) throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
      const read = await handle.read(buffer, 0, buffer.length, offset);
      if (!read.bytesRead) break;
      offset += read.bytesRead;
      if (offset > PHYSICAL_LIMIT) throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
      const bytes = Buffer.concat([tail, buffer.subarray(0, read.bytesRead)]);
      for (
        let at = bytes.indexOf(marker);
        at !== -1;
        at = bytes.indexOf(marker, at + marker.length)
      ) {
        count++;
        if (count > 1) return false;
        wireOffset = offset - read.bytesRead - tail.length + at + marker.length;
      }
      tail = bytes.subarray(Math.max(0, bytes.length - marker.length + 1));
    }
    assertLive(signal);
    if (count !== 1 || wireOffset === undefined) return false;
    // Bound the official reader's declared wire to this exact snapshot/slice.
    // State/version interpretation still belongs to the official reader.
    const header = Buffer.alloc(2);
    let filled = 0;
    while (filled < header.length) {
      assertLive(signal);
      if (performance.now() > deadline) throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
      const read = await handle.read(header, filled, header.length - filled, wireOffset + filled);
      if (!read.bytesRead) return false;
      filled += read.bytesRead;
    }
    assertLive(signal);
    return header[1]! > 0 && wireOffset + 2 + header[1]! <= offset;
  } finally {
    await handle.close();
  }
}

/** Copy one validated range of an already hash-pinned private snapshot. */
export async function copySnapshotRange(
  source: string,
  destination: string,
  offset: number,
  size: number,
  signal: AbortSignal,
): Promise<void> {
  validPath(source);
  validPath(destination);
  assertSnapshotRange(offset, size);
  assertLive(signal);
  const input = await open(source, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  let output: FileHandle | undefined;
  const deadline = performance.now() + IO_DEADLINE_MS;
  try {
    const before = await input.stat({ bigint: true });
    if (
      !before.isFile() ||
      before.size > BigInt(PHYSICAL_LIMIT) ||
      BigInt(offset + size) > before.size
    ) {
      throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
    }
    output = await open(destination, "wx", 0o600);
    const buffer = Buffer.alloc(64 * 1024);
    let copied = 0;
    while (copied < size) {
      assertLive(signal);
      if (performance.now() > deadline) throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
      const read = await input.read(
        buffer,
        0,
        Math.min(buffer.length, size - copied),
        offset + copied,
      );
      if (!read.bytesRead) throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
      let written = 0;
      while (written < read.bytesRead) {
        assertLive(signal);
        if (performance.now() > deadline) throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
        const result = await output.write(buffer, written, read.bytesRead - written);
        if (!result.bytesWritten) throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
        written += result.bytesWritten;
      }
      copied += read.bytesRead;
    }
    if (
      revision(before) !== revision(await input.stat({ bigint: true })) ||
      revision(before) !== revision(await lstat(source, { bigint: true }))
    ) {
      throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
    }
    assertLive(signal);
  } finally {
    await closeArtifactHandles(input, output);
  }
}

function assertSnapshotRange(offset: number, size: number): void {
  if (
    !Number.isSafeInteger(offset) ||
    !Number.isSafeInteger(size) ||
    offset < 0 ||
    size < 1 ||
    size > PHYSICAL_LIMIT ||
    offset + size > PHYSICAL_LIMIT
  ) {
    throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
  }
}
