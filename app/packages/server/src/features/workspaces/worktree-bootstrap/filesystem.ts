// Portions Copyright (c) 2026 Lovecast Inc. MIT License.
// Amble's copy/link plumbing is
// new: it enforces destination boundaries, exclusive creation and rollback.

import { constants as fsConstants } from "node:fs";
import { copyFile, lstat, mkdir, readdir, realpath, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { getRealpathAwareRelativePath } from "../../../utils/path.js";
import {
  assertWorktreeBootstrapCurrent,
  WorktreeBootstrapFenceError,
  type WorktreeBootstrapAssertCurrent,
} from "./fence.js";
import { splitRelativePath } from "./paths.js";
import type { WorktreeBootstrapSkipReason } from "./types.js";
import { MAX_WORKTREE_COPY_ENTRIES } from "./types.js";

export interface WorktreeBootstrapDeps {
  /** Must fail with EEXIST rather than overwrite an existing destination. */
  copyFile?: (source: string, destination: string) => Promise<void>;
  /** Platform-appropriate directory link; junction on Windows, symlink elsewhere. */
  createDirectoryLink?: (target: string, linkPath: string) => Promise<void>;
  removePath?: (path: string) => Promise<void>;
}

export type ResolvedWorktreeBootstrapDeps = Required<WorktreeBootstrapDeps>;

export const defaultWorktreeBootstrapDeps: ResolvedWorktreeBootstrapDeps = {
  copyFile: async (source, destination) => {
    await copyFile(source, destination, fsConstants.COPYFILE_EXCL);
  },
  createDirectoryLink: async (target, linkPath) => {
    // Junctions need no Windows developer mode and are refused across volumes,
    // which the caller reports as a recoverable `link_failed` entry.
    await symlink(target, linkPath, process.platform === "win32" ? "junction" : "dir");
  },
  removePath: async (path) => {
    await rm(path, { recursive: true, force: true });
  },
};

export function resolveWorktreeBootstrapDeps(
  deps: WorktreeBootstrapDeps | undefined,
): ResolvedWorktreeBootstrapDeps {
  return { ...defaultWorktreeBootstrapDeps, ...deps };
}

export type CopySourceInspection =
  | { ok: true; kind: "file" | "directory" }
  | { ok: false; reason: WorktreeBootstrapSkipReason; kind?: "file" | "directory" };

export type SourceKindInspection =
  | { ok: true; kind: "file" | "directory" }
  | { ok: false; reason: WorktreeBootstrapSkipReason; kind?: "file" | "directory" };

export type DestinationInspection =
  | { ok: true; destinationPath: string }
  | { ok: false; reason: WorktreeBootstrapSkipReason };

export type CopyOutcome =
  | { status: "copied"; kind: "file" | "directory" }
  | { status: "skipped"; reason: WorktreeBootstrapSkipReason; kind?: "file" | "directory" }
  | { status: "failed"; reason: "copy_failed"; kind?: "file" | "directory" };

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === "ENOENT";
}

function pathSegments(relativePath: string): string[] {
  return splitRelativePath(relativePath);
}

async function isRealpathInside(rootReal: string, candidate: string): Promise<boolean> {
  try {
    const resolved = await realpath(candidate);
    return getRealpathAwareRelativePath(rootReal, resolved) !== null;
  } catch {
    return false;
  }
}

async function inspectSymlinkTarget(options: {
  repoRootReal: string;
  sourcePath: string;
}): Promise<CopySourceInspection> {
  if (!(await isRealpathInside(options.repoRootReal, options.sourcePath))) {
    return { ok: false, reason: "symlink_escape" };
  }
  try {
    const targetStats = await lstat(await realpath(options.sourcePath));
    return targetStats.isFile()
      ? { ok: true, kind: "file" }
      : { ok: false, reason: "unsupported_type", kind: "directory" };
  } catch {
    return { ok: false, reason: "symlink_escape" };
  }
}

/** Classify one source without walking a directory tree. */
export async function inspectSourceKind(options: {
  repoRootReal: string;
  sourceRelativePath: string;
}): Promise<SourceKindInspection> {
  const sourcePath = join(options.repoRootReal, ...pathSegments(options.sourceRelativePath));

  let sourceStats;
  try {
    sourceStats = await lstat(sourcePath);
  } catch (error) {
    if (isMissing(error)) return { ok: false, reason: "missing_source" };
    throw error;
  }

  if (sourceStats.isSymbolicLink()) {
    return inspectSymlinkTarget({ repoRootReal: options.repoRootReal, sourcePath });
  }
  if (sourceStats.isFile()) return { ok: true, kind: "file" };
  if (!sourceStats.isDirectory()) {
    return { ok: false, reason: "unsupported_type" };
  }
  return { ok: true, kind: "directory" };
}

/**
 * Inspect an include/share source before any destination is created.
 *
 * Directories are walked without following links. Any link that resolves outside
 * the repository, any directory link, or any nested `.git` entry rejects the
 * whole entry so a partial or misleading copy is never produced.
 */
export async function inspectCopySource(options: {
  repoRootReal: string;
  sourceRelativePath: string;
}): Promise<CopySourceInspection> {
  const sourcePath = join(options.repoRootReal, ...pathSegments(options.sourceRelativePath));
  const kind = await inspectSourceKind(options);
  if (!kind.ok) {
    return kind.kind
      ? { ok: false, reason: kind.reason, kind: kind.kind }
      : { ok: false, reason: kind.reason };
  }
  if (kind.kind === "file") {
    return { ok: true, kind: "file" };
  }

  let inspected = 0;
  const pending = [sourcePath];
  while (pending.length > 0) {
    const current = pending.pop() as string;
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return { ok: false, reason: "copy_failed", kind: "directory" };
    }
    for (const entry of entries) {
      inspected += 1;
      if (inspected > MAX_WORKTREE_COPY_ENTRIES) {
        return { ok: false, reason: "entry_limit", kind: "directory" };
      }
      if (entry.name.toLowerCase() === ".git") {
        return { ok: false, reason: "unsafe_path", kind: "directory" };
      }
      const entryPath = join(current, entry.name);
      if (entry.isSymbolicLink()) {
        const target = await inspectSymlinkTarget({
          repoRootReal: options.repoRootReal,
          sourcePath: entryPath,
        });
        if (!target.ok) {
          return { ok: false, reason: target.reason, kind: "directory" };
        }
        continue;
      }
      if (entry.isDirectory()) {
        pending.push(entryPath);
      } else if (!entry.isFile()) {
        return { ok: false, reason: "unsupported_type", kind: "directory" };
      }
    }
  }

  return { ok: true, kind: "directory" };
}

/**
 * Ensure the destination parent is a real directory chain inside the worktree.
 *
 * Existing links are refused rather than followed, and a pre-existing destination
 * of any type (including a dangling link) is reported as `destination_exists`.
 */
export async function inspectDestination(options: {
  worktreeRootReal: string;
  relativePath: string;
  assertCurrent?: WorktreeBootstrapAssertCurrent;
}): Promise<DestinationInspection> {
  const segments = pathSegments(options.relativePath);
  if (segments.length === 0) {
    return { ok: false, reason: "unsafe_path" };
  }

  let current = options.worktreeRootReal;
  for (const segment of segments.slice(0, -1)) {
    current = join(current, segment);
    let stats;
    try {
      stats = await lstat(current);
    } catch (error) {
      if (!isMissing(error)) throw error;
      assertWorktreeBootstrapCurrent(options.assertCurrent);
      await mkdir(current);
      continue;
    }
    if (stats.isSymbolicLink() || !stats.isDirectory()) {
      return { ok: false, reason: "unsafe_destination_ancestor" };
    }
  }

  const destinationPath = join(current, segments[segments.length - 1] as string);
  try {
    await lstat(destinationPath);
    return { ok: false, reason: "destination_exists" };
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  return { ok: true, destinationPath };
}

class SymlinkEscapeDuringCopyError extends Error {}
class UnsupportedSourceDuringCopyError extends Error {}
class CopyOutcomeError extends Error {
  readonly reason: WorktreeBootstrapSkipReason;

  constructor(reason: WorktreeBootstrapSkipReason) {
    super(reason);
    this.reason = reason;
  }
}

async function createDestinationDirectory(destinationPath: string): Promise<void> {
  try {
    await mkdir(destinationPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new CopyOutcomeError("destination_exists");
    }
    throw error;
  }
}

async function copyFileIntoPlace(options: {
  sourcePath: string;
  destinationPath: string;
  deps: ResolvedWorktreeBootstrapDeps;
  assertCurrent?: WorktreeBootstrapAssertCurrent;
}): Promise<CopyOutcome> {
  try {
    assertWorktreeBootstrapCurrent(options.assertCurrent);
    await options.deps.copyFile(options.sourcePath, options.destinationPath);
    return { status: "copied", kind: "file" };
  } catch (error) {
    if (error instanceof WorktreeBootstrapFenceError) throw error;
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      return { status: "skipped", reason: "destination_exists", kind: "file" };
    }
    // A partial destination is only possible for a file we just created exclusively.
    await options.deps.removePath(options.destinationPath).catch(() => undefined);
    return { status: "failed", reason: "copy_failed", kind: "file" };
  }
}

async function copyDirectoryTree(options: {
  sourceRoot: string;
  destinationRoot: string;
  repoRootReal: string;
  deps: ResolvedWorktreeBootstrapDeps;
  assertCurrent?: WorktreeBootstrapAssertCurrent;
}): Promise<void> {
  const pending: Array<{ source: string; destination: string }> = [
    { source: options.sourceRoot, destination: options.destinationRoot },
  ];

  while (pending.length > 0) {
    const current = pending.pop() as { source: string; destination: string };
    const entries = await readdir(current.source, { withFileTypes: true });
    for (const entry of entries) {
      const sourcePath = join(current.source, entry.name);
      const destinationPath = join(current.destination, entry.name);

      if (entry.isSymbolicLink()) {
        if (!(await isRealpathInside(options.repoRootReal, sourcePath))) {
          throw new SymlinkEscapeDuringCopyError(sourcePath);
        }
        const targetStats = await lstat(await realpath(sourcePath));
        if (targetStats.isDirectory()) {
          throw new UnsupportedSourceDuringCopyError(sourcePath);
        }
        const outcome = await copyFileIntoPlace({
          sourcePath,
          destinationPath,
          deps: options.deps,
          assertCurrent: options.assertCurrent,
        });
        if (outcome.status !== "copied") throw new CopyOutcomeError(outcome.reason);
        continue;
      }
      if (entry.isDirectory()) {
        assertWorktreeBootstrapCurrent(options.assertCurrent);
        await createDestinationDirectory(destinationPath);
        pending.push({ source: sourcePath, destination: destinationPath });
        continue;
      }
      if (!entry.isFile()) {
        throw new UnsupportedSourceDuringCopyError(sourcePath);
      }
      const outcome = await copyFileIntoPlace({
        sourcePath,
        destinationPath,
        deps: options.deps,
        assertCurrent: options.assertCurrent,
      });
      if (outcome.status !== "copied") throw new CopyOutcomeError(outcome.reason);
    }
  }
}

/**
 * Copy one inspected file or directory into a prepared destination.
 *
 * Never overwrites: files use exclusive creation and directories are created
 * only after their destination was absent. A failed directory copy removes the
 * destination this call created.
 */
export async function copyInspectedSource(options: {
  repoRootReal: string;
  sourceRelativePath: string;
  destinationPath: string;
  inspection: Extract<CopySourceInspection, { ok: true }>;
  deps: ResolvedWorktreeBootstrapDeps;
  assertCurrent?: WorktreeBootstrapAssertCurrent;
}): Promise<CopyOutcome> {
  const sourcePath = join(options.repoRootReal, ...pathSegments(options.sourceRelativePath));

  if (options.inspection.kind === "file") {
    return copyFileIntoPlace({
      sourcePath,
      destinationPath: options.destinationPath,
      deps: options.deps,
      assertCurrent: options.assertCurrent,
    });
  }

  try {
    assertWorktreeBootstrapCurrent(options.assertCurrent);
    await mkdir(options.destinationPath);
  } catch (error) {
    if (error instanceof WorktreeBootstrapFenceError) throw error;
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      return { status: "skipped", reason: "destination_exists", kind: "directory" };
    }
    return { status: "failed", reason: "copy_failed", kind: "directory" };
  }

  try {
    await copyDirectoryTree({
      sourceRoot: sourcePath,
      destinationRoot: options.destinationPath,
      repoRootReal: options.repoRootReal,
      deps: options.deps,
      assertCurrent: options.assertCurrent,
    });
    return { status: "copied", kind: "directory" };
  } catch (error) {
    await options.deps.removePath(options.destinationPath).catch(() => undefined);
    if (error instanceof WorktreeBootstrapFenceError) throw error;
    if (error instanceof SymlinkEscapeDuringCopyError) {
      return { status: "skipped", reason: "symlink_escape", kind: "directory" };
    }
    if (error instanceof UnsupportedSourceDuringCopyError) {
      return { status: "skipped", reason: "unsupported_type", kind: "directory" };
    }
    if (error instanceof CopyOutcomeError) {
      return error.reason === "copy_failed"
        ? { status: "failed", reason: "copy_failed", kind: "directory" }
        : { status: "skipped", reason: error.reason, kind: "directory" };
    }
    return { status: "failed", reason: "copy_failed", kind: "directory" };
  }
}

export type LinkOutcome =
  | { status: "linked" }
  | { status: "skipped"; reason: "destination_exists" | "link_failed" };

/** Create one directory link to a shared source without following the destination. */
export async function linkSharedDirectory(options: {
  targetPath: string;
  destinationPath: string;
  deps: ResolvedWorktreeBootstrapDeps;
  assertCurrent?: WorktreeBootstrapAssertCurrent;
}): Promise<LinkOutcome> {
  try {
    assertWorktreeBootstrapCurrent(options.assertCurrent);
    await options.deps.createDirectoryLink(options.targetPath, options.destinationPath);
    return { status: "linked" };
  } catch (error) {
    if (error instanceof WorktreeBootstrapFenceError) throw error;
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      return { status: "skipped", reason: "destination_exists" };
    }
    return { status: "skipped", reason: "link_failed" };
  }
}
