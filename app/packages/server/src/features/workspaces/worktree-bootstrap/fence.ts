// Amble-specific continuation fence. The session supplies the current
// project/session authority check; bootstrap must stop before any later read
// result is used or any filesystem mutation happens.

export type WorktreeBootstrapAssertCurrent = () => void;

export class WorktreeBootstrapFenceError extends Error {
  constructor(readonly fenceCause: unknown) {
    super("Worktree bootstrap continuation was refused");
    this.name = "WorktreeBootstrapFenceError";
  }
}

/**
 * Call the caller's current-authority fence.
 *
 * A rejection is wrapped so the orchestration catch can distinguish it from an
 * ordinary filesystem failure: a stale project/session must abort, not be
 * degraded into a `bootstrap_failed` warning that lets creation continue.
 */
export function assertWorktreeBootstrapCurrent(
  assertCurrent: WorktreeBootstrapAssertCurrent | undefined,
): void {
  if (!assertCurrent) return;
  try {
    assertCurrent();
  } catch (error) {
    throw new WorktreeBootstrapFenceError(error);
  }
}

export function unwrapWorktreeBootstrapFenceError(error: unknown): Error | null {
  if (!(error instanceof WorktreeBootstrapFenceError)) return null;
  return error.fenceCause instanceof Error
    ? error.fenceCause
    : new Error("Worktree bootstrap continuation was refused");
}
