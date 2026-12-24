export interface ManagedWorktreeForCleanup {
  path: string;
  /** Epoch milliseconds; null or undefined sorts as oldest. */
  lastUsedAt: number | null | undefined;
  ownedByLiveChat: boolean;
  /** The current directory of a running agent or terminal is this worktree or inside it. */
  isCwdOfRunningAgentOrTerminal: boolean;
}

export interface WorktreeCleanupPlan {
  /** Worktrees to remove, oldest first. */
  remove: ManagedWorktreeForCleanup[];
  /** Over the limit but protected, with why. */
  protected: Array<{ path: string; reason: "live-chat" | "in-use" | "recent" }>;
}

/**
 * Chooses which worktrees cleanup should try to remove. Every managed worktree counts toward
 * the limit, a protected one included; only the oldest ones above it are candidates, and a
 * worktree owned by a live chat or in use as a working directory is never one of them.
 */
export function planWorktreeCleanup(input: {
  worktrees: readonly ManagedWorktreeForCleanup[];
  keepCount: number;
  /** Used after this time (epoch ms) means too recent to remove, e.g. a just-made worktree. */
  usedSince?: number;
}): WorktreeCleanupPlan {
  const { worktrees, keepCount, usedSince = Infinity } = input;
  const overBy = worktrees.length - keepCount;
  if (!Number.isInteger(keepCount) || keepCount < 1 || overBy <= 0) {
    return { remove: [], protected: [] };
  }
  // Oldest first; equal times keep input order so the plan is stable.
  const oldestFirst = worktrees
    .map((worktree, index) => ({ worktree, index }))
    .sort(
      (a, b) =>
        (a.worktree.lastUsedAt ?? -Infinity) - (b.worktree.lastUsedAt ?? -Infinity) ||
        a.index - b.index,
    )
    .map(({ worktree }) => worktree);

  const remove: ManagedWorktreeForCleanup[] = [];
  const kept: WorktreeCleanupPlan["protected"] = [];
  for (const worktree of oldestFirst) {
    if (remove.length >= overBy) break;
    if (worktree.ownedByLiveChat) {
      kept.push({ path: worktree.path, reason: "live-chat" });
    } else if (worktree.isCwdOfRunningAgentOrTerminal) {
      kept.push({ path: worktree.path, reason: "in-use" });
    } else if ((worktree.lastUsedAt ?? -Infinity) > usedSince) {
      kept.push({ path: worktree.path, reason: "recent" });
    } else {
      remove.push(worktree);
    }
  }
  return { remove, protected: kept };
}
