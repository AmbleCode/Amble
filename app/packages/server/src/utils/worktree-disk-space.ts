import { stat, statfs } from "node:fs/promises";
import path from "node:path";

/** Refuse a new worktree below this much free space unless the caller explicitly overrides. */
export const MIN_WORKTREE_FREE_BYTES = 1024 * 1024 * 1024;

export class WorktreeLowDiskSpaceError extends Error {
  readonly code = "WORKTREE_LOW_DISK";
  constructor(
    readonly freeBytes: number,
    readonly requiredBytes: number,
  ) {
    const freeMb = Math.max(0, Math.floor(freeBytes / (1024 * 1024)));
    const requiredMb = Math.ceil(requiredBytes / (1024 * 1024));
    super(
      `Not enough free disk space to create a worktree: ${freeMb} MB free, ${requiredMb} MB required. Free some space or retry with allowLowDisk.`,
    );
    this.name = "WorktreeLowDiskSpaceError";
  }
}

export interface WorktreeDiskSpaceDeps {
  stat: typeof stat;
  statfs: typeof statfs;
}

async function nearestExistingDirectory(target: string, deps: WorktreeDiskSpaceDeps) {
  let current = path.resolve(target);
  for (let depth = 0; depth < 128; depth += 1) {
    try {
      const info = await deps.stat(current);
      return info.isDirectory() ? current : path.dirname(current);
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return null;
      current = parent;
    }
  }
  return null;
}

/** Refuse to start a worktree checkout when its destination volume is nearly full. */
export async function assertWorktreeDiskSpace(
  input: { path: string; allowLowDisk?: boolean; minimumFreeBytes?: number },
  deps: WorktreeDiskSpaceDeps = { stat, statfs },
): Promise<void> {
  if (input.allowLowDisk) return;
  const minimum = input.minimumFreeBytes ?? MIN_WORKTREE_FREE_BYTES;
  const directory = await nearestExistingDirectory(input.path, deps);
  if (!directory) return;
  try {
    const fs = await deps.statfs(directory);
    const freeBytes = Number(fs.bavail) * Number(fs.bsize);
    if (Number.isFinite(freeBytes) && freeBytes < minimum) {
      throw new WorktreeLowDiskSpaceError(freeBytes, minimum);
    }
  } catch (error) {
    if (error instanceof WorktreeLowDiskSpaceError) throw error;
    // Statfs is unavailable on some filesystems; let Git's own failure describe it.
  }
}
