import type {
  GitToolsOperation,
  GitToolsWorktreeDetails,
  GitToolsWorktreesDetails,
} from "@getpaseo/protocol/git-tools";

/** An immutable reviewed target, never registration or mutation authority. */
export interface GitWorktreeSelection {
  sourceKey: string;
  workspaceId: string;
  worktreesToken: string;
  target: GitToolsWorktreeDetails;
}

export function gitWorktreeLockProblem(
  row: GitToolsWorktreeDetails,
  rows?: readonly GitToolsWorktreeDetails[],
) {
  if (rows && rows.filter((entry) => entry.worktreeId === row.worktreeId).length !== 1)
    return "This worktree has multiple registrations. Inspect its registrations before changing the lock.";
  if (row.kind !== "linked") return "Only registered linked worktrees support lock changes here.";
  if (row.missing || row.prunable)
    return "This worktree needs inspection before its lock can be changed.";
  return null;
}

export function selectGitWorktree(
  sourceKey: string,
  page: GitToolsWorktreesDetails,
  worktreeId: string,
): GitWorktreeSelection | null {
  const rows = page.rows.filter((row) => row.worktreeId === worktreeId);
  if (rows.length !== 1 || gitWorktreeLockProblem(rows[0])) return null;
  return {
    sourceKey,
    workspaceId: page.workspaceId,
    worktreesToken: page.worktreesToken,
    target: Object.assign({}, rows[0]),
  };
}

export function gitWorktreeSelectionProblem(
  sourceKey: string,
  page: GitToolsWorktreesDetails | null,
  selection: GitWorktreeSelection,
) {
  const stale = "Worktree details changed. Refresh and review this lock change again.";
  if (
    !page ||
    sourceKey !== selection.sourceKey ||
    page.workspaceId !== selection.workspaceId ||
    page.worktreesToken !== selection.worktreesToken
  )
    return stale;
  const rows = page.rows.filter((row) => row.worktreeId === selection.target.worktreeId);
  if (rows.length !== 1) return stale;
  const row = rows[0];
  // Full observed target facts stay tied to the reviewed name and commit.
  if (
    Object.keys(selection.target).some(
      (key) => row[key as keyof typeof row] !== selection.target[key as keyof typeof row],
    )
  )
    return stale;
  return gitWorktreeLockProblem(row);
}

export function gitWorktreeLockOperation(selection: GitWorktreeSelection): GitToolsOperation {
  const { worktreeId, locked } = selection.target;
  const worktreesToken = selection.worktreesToken;
  return locked
    ? { kind: "worktreeUnlock", worktreeId, worktreesToken, confirm: true }
    : { kind: "worktreeLock", worktreeId, worktreesToken };
}
