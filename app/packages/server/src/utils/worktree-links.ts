// Git for Windows follows NTFS junctions while removing a worktree and deletes the files they
// point to, with or without --force. Shared directories are junctions into the primary checkout,
// so every link is taken out of a worktree before anything is asked to remove it.

import type { Dirent } from "node:fs";
import { lstat, mkdir, readdir, readlink, stat, symlink, unlink } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { runGitCommand } from "./run-git-command.js";

interface WorktreeLink {
  path: string;
  target: string;
}

/** A link could not be read or removed, so the worktree must not be removed. */
export class WorktreeLinkError extends Error {}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === "ENOENT";
}

/** Every directory or dangling link below `root`, found without following any of them. */
async function findDirectoryLinks(root: string): Promise<WorktreeLink[]> {
  const links: WorktreeLink[] = [];
  const pending = [root];
  for (let directory = pending.pop(); directory !== undefined; directory = pending.pop()) {
    let entries: Dirent[];
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
      if (isMissing(error)) continue;
      throw error;
    }
    for (const entry of entries) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        pending.push(path);
        continue;
      }
      if (!entry.isSymbolicLink()) continue;
      // Windows also lists other reparse points, such as cloud folders, as links.
      const stats = await lstat(path);
      if (!stats.isSymbolicLink()) {
        if (stats.isDirectory()) pending.push(path);
        continue;
      }
      const targetStats = await stat(path).catch(() => null);
      if (targetStats && !targetStats.isDirectory()) continue;
      links.push({ path, target: await readlink(path) });
    }
  }
  return links;
}

/**
 * Committed symlinks that Git still sees as unchanged. Git unlinks these without following them,
 * and removing them here would make a clean worktree look modified.
 */
async function readUnchangedTrackedLinks(worktreePath: string): Promise<Set<string>> {
  if (!(await lstat(join(worktreePath, ".git")).catch(() => null))) return new Set();
  const options = {
    cwd: worktreePath,
    envOverlay: { GIT_OPTIONAL_LOCKS: "0" },
    maxOutputBytes: 256 * 1024 * 1024,
  };
  try {
    const index = await runGitCommand(["ls-files", "--stage", "-z"], options);
    const tracked = new Set(
      index.stdout
        .split("\0")
        .filter((entry) => entry.startsWith("120000 "))
        .map((entry) => entry.slice(entry.indexOf("\t") + 1)),
    );
    if (tracked.size === 0) return tracked;
    const status = await runGitCommand(
      ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=no"],
      options,
    );
    for (const entry of status.stdout.split("\0")) tracked.delete(entry.slice(3));
    return tracked;
  } catch {
    // Unknown to Git, so treat every link as one that must be unlinked.
    return new Set();
  }
}

async function findRemovableLinks(worktreePath: string): Promise<WorktreeLink[]> {
  const links = await findDirectoryLinks(worktreePath);
  if (links.length === 0) return links;
  const tracked = await readUnchangedTrackedLinks(worktreePath);
  return links.filter(
    (link) => !tracked.has(relative(worktreePath, link.path).split(sep).join("/")),
  );
}

/** Recreate unlinked links when the checkout survived; a removed or half-removed one has no .git. */
async function restoreLinks(
  worktreePath: string,
  links: WorktreeLink[],
  cause?: unknown,
): Promise<void> {
  if (links.length === 0) return;
  if (!(await lstat(join(worktreePath, ".git")).catch(() => null))) return;
  const failed: string[] = [];
  for (const { path, target } of links) {
    try {
      await mkdir(dirname(path), { recursive: true });
      await symlink(target, path, isAbsolute(target) ? "junction" : "dir");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") failed.push(`${path} -> ${target}`);
    }
  }
  if (failed.length === 0) return;
  const reason = cause instanceof Error ? `${cause.message}\n` : "";
  throw new Error(`${reason}Could not restore worktree links: ${failed.join(", ")}`, { cause });
}

/**
 * Run a worktree removal with the worktree's directory links unlinked, never their targets.
 * `remove` does not run when a link cannot be removed. Links come back if the checkout remains.
 * Only Windows needs this: elsewhere Git unlinks symlinks without following them.
 */
export async function withWorktreeLinksRemoved<T>(
  worktreePath: string,
  remove: () => Promise<T>,
  /** Refusals that must happen while the links are still in place. */
  beforeUnlink?: () => Promise<void>,
): Promise<T> {
  if (process.platform !== "win32") return remove();
  const links = await findRemovableLinks(worktreePath).catch((error: unknown) => {
    throw new WorktreeLinkError(
      `Could not check the worktree for links: ${(error as Error).message}`,
      { cause: error },
    );
  });
  if (links.length === 0) return remove();
  await beforeUnlink?.();

  const unlinked: WorktreeLink[] = [];
  let result: T;
  try {
    for (const link of links) {
      try {
        await unlink(link.path);
      } catch (error) {
        if (isMissing(error)) continue;
        throw new WorktreeLinkError(
          `Could not remove the link ${link.path}; the worktree was not removed: ${(error as Error).message}`,
          { cause: error },
        );
      }
      unlinked.push(link);
    }
    result = await remove();
  } catch (error) {
    await restoreLinks(worktreePath, unlinked, error);
    throw error;
  }
  await restoreLinks(worktreePath, unlinked);
  return result;
}
