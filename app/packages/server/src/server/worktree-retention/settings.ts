/**
 * Host-local worktree retention settings (ADR-0448). Persisted under `worktrees` in config.json
 * and reported on the daemon config as `worktreeAutoCleanup`, `worktreeKeepCount` and
 * `worktreeAskBeforeDelete`.
 */
export const DEFAULT_WORKTREE_AUTO_CLEANUP = false;
export const DEFAULT_WORKTREE_KEEP_COUNT = 15;
export const DEFAULT_WORKTREE_ASK_BEFORE_DELETE = true;

export interface WorktreeRetentionSettings {
  autoCleanup: boolean;
  keepCount: number;
  askBeforeDelete: boolean;
}

export const DEFAULT_WORKTREE_RETENTION_SETTINGS: WorktreeRetentionSettings = {
  autoCleanup: DEFAULT_WORKTREE_AUTO_CLEANUP,
  keepCount: DEFAULT_WORKTREE_KEEP_COUNT,
  askBeforeDelete: DEFAULT_WORKTREE_ASK_BEFORE_DELETE,
};

/** Fills defaults and rejects a zero, negative or non-integer count by falling back to the default. */
export function resolveWorktreeRetentionSettings(
  stored:
    | { autoCleanup?: boolean; keepCount?: number; askBeforeDelete?: boolean }
    | undefined,
): WorktreeRetentionSettings {
  const keepCount = stored?.keepCount;
  return {
    autoCleanup: stored?.autoCleanup ?? DEFAULT_WORKTREE_AUTO_CLEANUP,
    keepCount:
      typeof keepCount === "number" && Number.isInteger(keepCount) && keepCount > 0
        ? keepCount
        : DEFAULT_WORKTREE_KEEP_COUNT,
    askBeforeDelete: stored?.askBeforeDelete ?? DEFAULT_WORKTREE_ASK_BEFORE_DELETE,
  };
}
