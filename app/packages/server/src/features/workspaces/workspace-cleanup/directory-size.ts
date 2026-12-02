import type { BigIntStats, Dir, Dirent } from "node:fs";
import { lstat, opendir, realpath } from "node:fs/promises";
import { isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import type { WorkspaceCleanupSize } from "@getpaseo/protocol/workspace-cleanup";

export type DirectorySizeReason =
  | "missing"
  | "denied"
  | "timeout"
  | "bounded"
  | "unreadable"
  | "unsafe-root";

export interface DirectorySizeMeasurement extends WorkspaceCleanupSize {
  reason?: DirectorySizeReason;
}

export interface MeasureDirectorySizeOptions {
  signal?: AbortSignal;
  maxEntries?: number;
  maxDepth?: number;
  timeoutMs?: number;
  now?: () => number;
}

const DEFAULT_MAX_ENTRIES = 20_000;
const DEFAULT_MAX_DEPTH = 40;
const DEFAULT_TIMEOUT_MS = 4_000;

function unavailable(reason: DirectorySizeReason): DirectorySizeMeasurement {
  return {
    status: "unavailable",
    bytes: null,
    bounded: reason === "timeout" || reason === "bounded",
    skippedSymlinks: 0,
    reason,
  };
}

function errorReason(error: unknown): DirectorySizeReason {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code)
      : "";
  if (code === "ENOENT") return "missing";
  if (code === "EACCES" || code === "EPERM") return "denied";
  return "unreadable";
}

interface DirectoryIdentity {
  path: string;
  canonical: string;
  dev: bigint;
  ino: bigint;
  depth: number;
}
class IdentityChanged extends Error {
  constructor(readonly symbolic = false) {
    super("Directory identity changed");
  }
}
class BudgetEnded extends Error {
  constructor(readonly reason: "cancelled" | "timeout" | "bounded") {
    super("Size measurement stopped");
  }
}
const sameNode = (left: BigIntStats, right: BigIntStats) =>
  left.dev === right.dev && left.ino === right.ino;
function finiteLimit(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : fallback;
}

/**
 * Apparent bytes below an already-approved workspace root. This grants no path access.
 * Directory iteration buffers one entry and checks budgets between metadata operations.
 * Queued descents pin canonical path and device/inode identity, checked around open/read.
 * This path-based check is not an atomic filesystem sandbox; Node cannot cancel an
 * in-flight metadata syscall. Hard links count per name (apparent size).
 */
export async function measureDirectorySize(
  root: string,
  options: MeasureDirectorySizeOptions = {},
): Promise<DirectorySizeMeasurement> {
  const resolvedRoot = resolve(root);
  if (!resolvedRoot || resolvedRoot === parse(resolvedRoot).root) return unavailable("unsafe-root");

  const maxEntries = finiteLimit(options.maxEntries, DEFAULT_MAX_ENTRIES);
  const maxDepth = finiteLimit(options.maxDepth, DEFAULT_MAX_DEPTH);
  const timeoutMs = finiteLimit(options.timeoutMs, DEFAULT_TIMEOUT_MS);
  const now = options.now ?? Date.now;
  const deadline = now() + timeoutMs;
  let bytes = 0,
    entries = 0,
    skippedSymlinks = 0,
    unreadable = 0;
  let bounded = false;
  let canonicalRoot: string | undefined;

  const budget = (enumerating = false) => {
    if (options.signal?.aborted) throw new BudgetEnded("cancelled");
    if (now() >= deadline) throw new BudgetEnded("timeout");
    if (enumerating && entries >= maxEntries) throw new BudgetEnded("bounded");
  };
  const belowRoot = (canonical: string) => {
    if (canonicalRoot === undefined) return true;
    const suffix = relative(canonicalRoot, canonical);
    return suffix !== ".." && !suffix.startsWith(`..${sep}`) && !isAbsolute(suffix);
  };
  async function statPath(path: string) {
    budget();
    const stat = await lstat(path, { bigint: true });
    budget();
    return stat;
  }
  async function inspectDirectory(path: string, depth: number): Promise<DirectoryIdentity> {
    const before = await statPath(path);
    if (before.isSymbolicLink()) throw new IdentityChanged(true);
    if (!before.isDirectory()) throw new IdentityChanged();
    budget();
    const canonical = await realpath(path);
    budget();
    if (!belowRoot(canonical)) throw new IdentityChanged();
    const after = await statPath(path);
    if (after.isSymbolicLink()) throw new IdentityChanged(true);
    if (!after.isDirectory() || !sameNode(before, after)) throw new IdentityChanged();
    return { path, canonical, dev: after.dev, ino: after.ino, depth };
  }
  async function assertDirectory(expected: DirectoryIdentity) {
    const current = await inspectDirectory(expected.path, expected.depth);
    if (
      current.canonical !== expected.canonical ||
      current.dev !== expected.dev ||
      current.ino !== expected.ino
    )
      throw new IdentityChanged();
  }

  async function visitChild(
    current: DirectoryIdentity,
    dirent: Dirent,
    assertScope: () => Promise<void>,
    stack: DirectoryIdentity[],
  ) {
    const child = join(current.canonical, dirent.name);
    if (dirent.isSymbolicLink()) {
      skippedSymlinks += 1;
      return;
    }
    try {
      const stat = await statPath(child);
      await assertScope();
      if (stat.isSymbolicLink()) {
        skippedSymlinks += 1;
        return;
      }
      if (stat.isDirectory()) {
        if (current.depth + 1 > maxDepth) {
          bounded = true;
          return;
        }
        const queued = await inspectDirectory(child, current.depth + 1);
        // Pin the entry observed before the canonical lookup, too.
        if (queued.dev !== stat.dev || queued.ino !== stat.ino) throw new IdentityChanged();
        await assertScope();
        stack.push(queued);
      } else if (stat.isFile()) bytes += Number(stat.size);
    } catch (error) {
      if (error instanceof BudgetEnded) throw error;
      if (error instanceof IdentityChanged && error.symbolic) skippedSymlinks += 1;
      else unreadable += 1;
    }
  }
  async function scanDirectory(
    current: DirectoryIdentity,
    rootIdentity: DirectoryIdentity,
    stack: DirectoryIdentity[],
  ): Promise<DirectorySizeMeasurement | undefined> {
    let directory: Dir | undefined;
    const assertScope = async () => {
      await assertDirectory(rootIdentity);
      if (current !== rootIdentity) await assertDirectory(current);
    };
    try {
      await assertScope();
      budget(true);
      directory = await opendir(current.path, { bufferSize: 1 });
      budget();
      // opendir has no O_NOFOLLOW option. Reject a swap during open before reading.
      await assertScope();
      for (;;) {
        budget(true);
        await assertScope();
        const dirent = await directory.read();
        budget();
        await assertScope();
        if (dirent === null) break;
        entries += 1;
        if (dirent.name === "." || dirent.name === "..") continue;
        await visitChild(current, dirent, assertScope, stack);
      }
    } catch (error) {
      if (error instanceof BudgetEnded) throw error;
      if (current === rootIdentity)
        return unavailable(error instanceof IdentityChanged ? "unsafe-root" : errorReason(error));
      if (error instanceof IdentityChanged && error.symbolic) skippedSymlinks += 1;
      unreadable += 1;
    } finally {
      if (directory) {
        try {
          await directory.close();
        } catch {
          unreadable += 1;
        }
      }
    }
    return undefined;
  }

  try {
    const rootStat = await statPath(resolvedRoot);
    if (rootStat.isSymbolicLink()) return unavailable("unsafe-root");
    if (!rootStat.isDirectory()) {
      return rootStat.isFile()
        ? { status: "measured", bytes: Number(rootStat.size), bounded: false, skippedSymlinks: 0 }
        : unavailable("unsafe-root");
    }
    const rootIdentity = await inspectDirectory(resolvedRoot, 0);
    if (rootIdentity.dev !== rootStat.dev || rootIdentity.ino !== rootStat.ino)
      return unavailable("unsafe-root");
    canonicalRoot = rootIdentity.canonical;
    const stack: DirectoryIdentity[] = [rootIdentity];
    while (stack.length > 0) {
      budget(true);
      const failure = await scanDirectory(stack.pop()!, rootIdentity, stack);
      if (failure) return failure;
    }
    return bounded || unreadable > 0
      ? {
          status: "at-least",
          bytes,
          bounded: true,
          skippedSymlinks,
          reason: unreadable > 0 ? "unreadable" : "bounded",
        }
      : { status: "measured", bytes, bounded: false, skippedSymlinks };
  } catch (error) {
    if (error instanceof BudgetEnded) {
      if (error.reason === "cancelled")
        return { ...unavailable("timeout"), bytes, skippedSymlinks };
      return { status: "at-least", bytes, bounded: true, skippedSymlinks, reason: error.reason };
    }
    return unavailable(error instanceof IdentityChanged ? "unsafe-root" : errorReason(error));
  }
}
