import type { Logger } from "pino";

import { planWorktreeCleanup, type ManagedWorktreeForCleanup } from "./planner.js";
import type { WorktreeRetentionSettings } from "./settings.js";

export type WorktreeCleanupSkipReason =
  | "live-chat"
  | "in-use"
  | "recent"
  | "not-amble-owned"
  | { blocked: string };

export interface WorktreeCleanupSkip {
  path: string;
  reason: WorktreeCleanupSkipReason;
}

/** A worktree used this recently may not have its chat yet, so cleanup leaves it. */
const RECENT_USE_MS = 60 * 60 * 1000;

export interface WorktreeCleanupResult {
  /** False when cleanup is off or there was nothing to look at. */
  ran: boolean;
  removed: string[];
  skipped: WorktreeCleanupSkip[];
}

export interface RemoveWorktreeOutcome {
  removed: boolean;
  /** Why it stayed, when it did. */
  reason?: string;
}

export interface WorktreeCleanupDeps {
  /** Read on every run, so a switch turned off takes effect at once. */
  getSettings(): WorktreeRetentionSettings;
  /** Every managed worktree, so the keep limit counts all of them. */
  listManagedWorktrees(): Promise<ManagedWorktreeForCleanup[]>;
  /** Proof Amble created the worktree (isPaseoOwnedWorktreeCwd). Anything else is never touched. */
  isAmbleOwned(path: string): Promise<boolean>;
  /**
   * Removes through the archive and delete path with its uncommitted-changes guard. It must
   * refuse a dirty worktree and report why, not delete.
   */
  removeWorktree(path: string): Promise<RemoveWorktreeOutcome>;
  /** Extra check right before each removal (unpushed commits, ignored files, new use). */
  findBlocker?(path: string): Promise<string | null>;
  logger?: Pick<Logger, "info" | "warn">;
}

/**
 * Removes the oldest worktrees above the keep limit, only when the person turned automatic
 * cleanup on. Everything it cannot remove safely is left in place and recorded with a reason.
 */
export async function runWorktreeCleanup(
  deps: WorktreeCleanupDeps,
): Promise<WorktreeCleanupResult> {
  const settings = deps.getSettings();
  // Strict: only an explicit true runs. Absent, false or anything else does nothing.
  if (settings.autoCleanup !== true) return { ran: false, removed: [], skipped: [] };

  const managed = await deps.listManagedWorktrees();
  const skipped: WorktreeCleanupSkip[] = [];
  const owned: ManagedWorktreeForCleanup[] = [];
  for (const worktree of managed) {
    if (await deps.isAmbleOwned(worktree.path)) owned.push(worktree);
    else skipped.push({ path: worktree.path, reason: "not-amble-owned" });
  }

  const plan = planWorktreeCleanup({
    worktrees: owned,
    keepCount: settings.keepCount,
    usedSince: Date.now() - RECENT_USE_MS,
  });
  for (const kept of plan.protected) skipped.push({ path: kept.path, reason: kept.reason });

  const removed: string[] = [];
  for (const worktree of plan.remove) {
    try {
      const blocker = (await deps.findBlocker?.(worktree.path)) ?? null;
      if (blocker) {
        skipped.push({ path: worktree.path, reason: { blocked: blocker } });
        continue;
      }
      const outcome = await deps.removeWorktree(worktree.path);
      if (outcome.removed) {
        removed.push(worktree.path);
        deps.logger?.info({ path: worktree.path }, "Removed worktree over the keep limit");
      } else {
        skipped.push({
          path: worktree.path,
          reason: { blocked: outcome.reason ?? "The worktree was left in place." },
        });
      }
    } catch (error) {
      skipped.push({
        path: worktree.path,
        reason: { blocked: error instanceof Error ? error.message : String(error) },
      });
      deps.logger?.warn({ err: error, path: worktree.path }, "Worktree cleanup skipped a worktree");
    }
  }
  return { ran: true, removed, skipped };
}
