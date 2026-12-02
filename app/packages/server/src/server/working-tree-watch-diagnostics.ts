/**
 * Diagnostic codes for working-tree watch decisions and the bounds that keep
 * them cheap. Server-local on purpose: these describe daemon-internal
 * degradation, and nothing outside the daemon reads them, so they do not
 * belong in `packages/protocol` (which would also make them a contract change
 * needing an ADR and a version bump).
 */
export const WORKING_TREE_WATCH_DIAGNOSTIC_CODES = {
  /**
   * A workspace was going to inherit an ancestor checkout's watch target, but
   * that checkout owns other repositories, so the target is the workspace cwd
   * instead. Watching the ancestor would inventory every sibling checkout.
   */
  ANCESTOR_REPO_ROOT_NARROWED: "WORKING_TREE_WATCH_ANCESTOR_REPO_ROOT_NARROWED",
  /**
   * An event batch was larger than the relevance filter is allowed to scan, so
   * it was accepted as one refresh instead of being filtered.
   */
  RELEVANCE_SCAN_BATCH_LIMIT: "WORKING_TREE_WATCH_RELEVANCE_SCAN_BATCH_LIMIT",
} as const;

export type WorkingTreeWatchDiagnosticCode =
  (typeof WORKING_TREE_WATCH_DIAGNOSTIC_CODES)[keyof typeof WORKING_TREE_WATCH_DIAGNOSTIC_CODES];
