import path from "node:path";
import { createHash } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import type { BigIntStats } from "node:fs";
import { GitToolsPathSchema } from "@getpaseo/protocol/git-tools";
import { openDownloadFile, downloadFileRevision } from "../../../server/file-explorer/service.js";
import { LFS_POINTER_BYTE_LIMIT, parseLfsPointer } from "./lfs-pointer.js";

export const LFS_WORKING_HASH_LIMIT = 32 * 1024 * 1024;
export const LFS_REQUEST_HASH_LIMIT = 64 * 1024 * 1024;

export interface LfsWorkingInput {
  /** Current admitted canonical workspace; this function discovers no workspace. */
  root: string;
  relativePath: string;
  signal: AbortSignal;
  /** Remaining request allowance, capped independently by the per-file bound. */
  remainingHashBytes: number;
  /** Live registered-source and current/historical path authority. */
  admit(): Promise<void>;
}

function fail(code: string): never {
  throw new Error(`GIT_TOOLS_LFS_${code}`);
}

function identity(stats: BigIntStats | null): string {
  return stats
    ? [
        stats.dev,
        stats.ino,
        stats.mode,
        stats.nlink,
        stats.size,
        stats.mtimeNs,
        stats.ctimeNs,
      ].join(":")
    : "absent";
}

async function admit(input: LfsWorkingInput) {
  if (input.signal.aborted) fail("DENIED");
  await input.admit();
  if (input.signal.aborted) fail("DENIED");
}

async function placement(input: LfsWorkingInput): Promise<BigIntStats | null> {
  if ((await realpath(input.root)) !== input.root) fail("SOURCE_CHANGED");
  const parts = input.relativePath.split("/");
  for (let count = 1; count <= parts.length; count++) {
    const candidate = path.join(input.root, ...parts.slice(0, count));
    let stats: BigIntStats;
    try {
      stats = await lstat(candidate, { bigint: true });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
      fail("PATH_DENIED");
    }
    if (count === parts.length) {
      if (!stats.isSymbolicLink() && (await realpath(candidate)) !== candidate) fail("PATH_DENIED");
      return stats;
    }
    if (!stats.isDirectory() || stats.isSymbolicLink() || (await realpath(candidate)) !== candidate)
      fail("PATH_DENIED");
  }
  fail("PATH_DENIED");
}

async function unchanged(input: LfsWorkingInput, expected: string) {
  if (identity(await placement(input)) !== expected) fail("SOURCE_CHANGED");
}

/** Complete bytes only, through the existing gateway; no filter or Git process runs here. */
export async function observeLfsWorking(input: LfsWorkingInput) {
  if (
    !GitToolsPathSchema.safeParse(input.relativePath).success ||
    !Number.isSafeInteger(input.remainingHashBytes) ||
    input.remainingHashBytes < 0 ||
    input.remainingHashBytes > LFS_REQUEST_HASH_LIMIT
  )
    fail("INVALID_REQUEST");
  await admit(input);
  const before = await placement(input);
  const revision = identity(before);
  if (!before || !before.isFile() || before.isSymbolicLink()) {
    await unchanged(input, revision);
    await admit(input);
    return {
      fact: before ? { kind: "non-regular" as const } : { kind: "absent" as const },
      identity: revision,
      hashedBytes: 0,
    };
  }
  if (before.nlink !== 1n) fail("PATH_DENIED");
  const maximum = Math.min(LFS_WORKING_HASH_LIMIT, input.remainingHashBytes);
  if (before.size > BigInt(maximum)) {
    await unchanged(input, revision);
    await admit(input);
    return {
      fact: {
        kind: "file" as const,
        byteLength: before.size.toString(),
        completeSha256: null,
        pointer: parseLfsPointer(new Uint8Array(), false),
        hashStatus: "bounded" as const,
      },
      identity: revision,
      hashedBytes: 0,
    };
  }
  const opened = await openDownloadFile(input);
  let completeSha256: string;
  let pointer: ReturnType<typeof parseLfsPointer>;
  try {
    if (identity(await opened.handle.stat({ bigint: true })) !== revision) fail("SOURCE_CHANGED");
    await unchanged(input, revision);
    const hash = createHash("sha256");
    const buffer = Buffer.alloc(Math.min(65536, Number(before.size) + 1));
    const small =
      before.size < BigInt(LFS_POINTER_BYTE_LIMIT) ? Buffer.alloc(Number(before.size)) : null;
    let position = 0;
    while (position < Number(before.size)) {
      await admit(input);
      const length = Math.min(buffer.length, Number(before.size) - position);
      const { bytesRead } = await opened.handle.read(buffer, 0, length, position);
      if (!bytesRead) fail("SOURCE_CHANGED");
      const bytes = buffer.subarray(0, bytesRead);
      hash.update(bytes);
      small?.set(bytes, position);
      position += bytesRead;
    }
    const sentinel = await opened.handle.read(buffer, 0, 1, position);
    if (
      sentinel.bytesRead !== 0 ||
      (await downloadFileRevision(opened.handle)) !== opened.revision ||
      identity(await opened.handle.stat({ bigint: true })) !== revision
    )
      fail("SOURCE_CHANGED");
    await unchanged(input, revision);
    completeSha256 = hash.digest("hex");
    pointer = small ? parseLfsPointer(small) : { kind: "unverified-pointer", reason: "oversized" };
  } finally {
    await opened.handle.close();
  }
  await admit(input);
  return {
    fact: {
      kind: "file" as const,
      byteLength: before.size.toString(),
      completeSha256,
      pointer,
      hashStatus: "complete" as const,
    },
    identity: revision,
    hashedBytes: Number(before.size),
  };
}
