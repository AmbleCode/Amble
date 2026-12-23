import type { ManagedWorktreeEntry } from "@getpaseo/protocol/messages";

/**
 * The only place that knows how the host lists and removes managed worktrees. Removal goes through
 * the same archive request the rest of the app uses, so the host's dirty-worktree guard and safety
 * checks apply.
 */
export interface WorktreeRetentionClient {
  listManagedWorktrees(): Promise<{ worktrees: ManagedWorktreeEntry[] }>;
  archivePaseoWorktree(input: {
    worktreePath: string;
    scope: "worktree";
    onlyIfRemovable: true;
  }): Promise<{
    success: boolean;
    removedDirectory?: boolean;
    error: { message: string } | null;
    directoryLeftBehind?: { path: string; reason: string };
    archiveRefusal?: unknown;
  }>;
}

export async function listWorktrees(
  client: Pick<WorktreeRetentionClient, "listManagedWorktrees">,
): Promise<ManagedWorktreeEntry[]> {
  const result = await client.listManagedWorktrees();
  return result.worktrees;
}

/** Resolves with an error text when removal failed, or null when it worked. */
export async function removeWorktree(
  client: Pick<WorktreeRetentionClient, "archivePaseoWorktree">,
  path: string,
): Promise<string | null> {
  const result = await client.archivePaseoWorktree({
    worktreePath: path,
    scope: "worktree",
    onlyIfRemovable: true,
  });
  if (result.success && !result.directoryLeftBehind) {
    return null;
  }
  return (
    result.error?.message ??
    result.directoryLeftBehind?.reason ??
    (result.archiveRefusal ? "This worktree has changes that would be lost." : "")
  );
}

/** Nothing is sent to the host unless the person says yes. */
export async function confirmAndRemoveWorktree(
  client: Pick<WorktreeRetentionClient, "archivePaseoWorktree">,
  path: string,
  confirm: () => Promise<boolean>,
): Promise<string | null> {
  if (!(await confirm())) return null;
  return removeWorktree(client, path);
}
