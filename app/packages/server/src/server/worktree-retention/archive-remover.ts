import { randomUUID } from "node:crypto";

import { isPaseoOwnedWorktreeCwd } from "../../utils/worktree.js";
import { archiveByScope, type ArchiveDependencies } from "../workspace-archive-service.js";
import { DirtyWorktreeArchiveError } from "../../features/workspaces/workspace-management/index.js";
import type { RemoveWorktreeOutcome } from "./run-cleanup.js";

/**
 * Removal for cleanup goes through the one archive path: its uncommitted-changes guard, its
 * ownership proof and deletePaseoWorktree (which unlinks outside-pointing links first). Never
 * forced, and Git is asked to refuse late edits.
 */
export function createArchiveWorktreeRemover(
  getArchiveDependencies: () => ArchiveDependencies,
): (path: string) => Promise<RemoveWorktreeOutcome> {
  return async (path) => {
    const dependencies = { ...getArchiveDependencies(), preserveUncommittedChanges: true };
    try {
      const result = await archiveByScope(dependencies, {
        scope: { kind: "worktree", targetPath: path },
        force: false,
        requestId: `worktree-cleanup-${randomUUID()}`,
      });
      if (result.status === "blocked") {
        return { removed: false, reason: "Archiving was blocked until its warnings are reviewed." };
      }
      if (result.removedDirectory) return { removed: true };
      return {
        removed: false,
        reason: result.directoryLeftBehind?.reason ?? "The worktree directory was kept.",
      };
    } catch (error) {
      if (error instanceof DirtyWorktreeArchiveError) {
        return {
          removed: false,
          reason: error.statusCheckFailed
            ? "Git could not check the worktree for uncommitted changes."
            : "The worktree has uncommitted changes.",
        };
      }
      throw error;
    }
  };
}

/** Ownership proof for cleanup: only worktrees Amble created are ever candidates. */
export function createAmbleOwnershipCheck(options: {
  paseoHome?: string;
  worktreesRoot?: string;
}): (path: string) => Promise<boolean> {
  return async (path) => {
    try {
      return (await isPaseoOwnedWorktreeCwd(path, options)).allowed;
    } catch {
      return false;
    }
  };
}
