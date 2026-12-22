import { readdir, realpath, rmdir, unlink } from "node:fs/promises";
import { join } from "node:path";

import { isRealpathInsideRoot } from "../../utils/path.js";

export interface UnlinkedLink {
  /** Path of the link inside the worktree. */
  path: string;
  /** Where it pointed, or null when the target no longer resolved. */
  target: string | null;
}

/**
 * Removes the link itself, never what it leads to. `unlink` removes a symbolic link and, on
 * Windows, a junction or directory symlink; `rmdir` is the fallback for platforms that report a
 * directory link as a directory. Neither follows the link, and nothing here is recursive.
 */
async function removeLinkOnly(linkPath: string): Promise<void> {
  try {
    await unlink(linkPath);
    return;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return;
    if (code !== "EPERM" && code !== "EISDIR" && code !== "EACCES") throw error;
  }
  await rmdir(linkPath);
}

/**
 * Finds symbolic links and Windows junctions inside a worktree that lead outside it (or nowhere)
 * and unlinks them without following them, so a later recursive removal of the worktree cannot
 * reach files that belong to someone else. Links that stay inside the worktree are left alone.
 * Real directories are walked; a link is never entered.
 */
export async function unlinkLinksPointingOutsideWorktree(
  worktreePath: string,
): Promise<UnlinkedLink[]> {
  const realRoot = await realpath(worktreePath);
  const removed: UnlinkedLink[] = [];
  const pending = [worktreePath];
  for (let directory = pending.pop(); directory !== undefined; directory = pending.pop()) {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    for (const entry of entries) {
      const entryPath = join(directory, entry.name);
      if (entry.isSymbolicLink()) {
        let target: string | null = null;
        try {
          target = await realpath(entryPath);
        } catch {
          // A dangling link reaches nothing, and removing it is harmless.
        }
        if (target === null || !isRealpathInsideRoot(realRoot, target)) {
          await removeLinkOnly(entryPath);
          removed.push({ path: entryPath, target });
        }
        continue;
      }
      // The worktree's own `.git` is a pointer file or directory Git removes itself.
      if (entry.isDirectory() && !(directory === worktreePath && entry.name === ".git")) {
        pending.push(entryPath);
      }
    }
  }
  return removed;
}
