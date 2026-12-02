// Portions Copyright (c) 2026 Lovecast Inc. MIT License. See README.md.

/** Repo-root convention file naming gitignored paths to copy into each new worktree. */
export const WORKTREE_INCLUDE_FILE = ".worktreeinclude";

/** Bound the work one include file can request; larger files are reported and ignored. */
export const MAX_WORKTREE_INCLUDE_FILE_BYTES = 256 * 1024;
export const MAX_WORKTREE_INCLUDE_ENTRIES = 1000;

/** Bound the reviewed shared-directory list and one copied tree. */
export const MAX_WORKTREE_SHARED_DIRECTORIES = 100;
export const MAX_WORKTREE_COPY_ENTRIES = 50_000;

export type WorktreeSharedDirectoryMode = "link" | "copy";

/**
 * Why an entry was not prepared. Every reason leaves the worktree usable:
 * callers must report it instead of failing or silently overwriting data.
 */
export type WorktreeBootstrapSkipReason =
  | "unsupported_glob"
  | "unsafe_path"
  | "symlink_escape"
  | "tracked_source"
  | "not_ignored"
  | "missing_source"
  | "unsupported_type"
  | "destination_exists"
  | "unsafe_destination_ancestor"
  | "link_failed"
  | "copy_failed"
  | "entry_limit"
  | "aborted";

export type WorktreeBootstrapOperation = "copy" | "share";

export interface WorktreeBootstrapEntryResult {
  /** Repo-relative path with forward slashes; never an absolute path or file content. */
  path: string;
  operation: WorktreeBootstrapOperation;
  status: "copied" | "linked" | "skipped" | "failed";
  reason?: WorktreeBootstrapSkipReason;
  kind?: "file" | "directory";
  /** Present for shares so a fallback copy is distinguishable from a real link. */
  mode?: WorktreeSharedDirectoryMode;
}

export type WorktreeBootstrapWarningCode =
  | "include_file_invalid"
  | "include_file_too_large"
  | "include_entry_limit"
  | "invalid_shared_directories"
  | "shared_directory_limit"
  | "invalid_shared_directory"
  | "bootstrap_failed"
  | "cancelled";

export interface WorktreeBootstrapWarning {
  code: WorktreeBootstrapWarningCode;
  /** Configured/repo-relative value when the warning concerns one entry. */
  path?: string;
  message: string;
}

export interface WorktreeBootstrapReport {
  includeFile: {
    present: boolean;
    declaredEntries: number;
  };
  entries: WorktreeBootstrapEntryResult[];
  warnings: WorktreeBootstrapWarning[];
  counts: {
    copied: number;
    linked: number;
    skipped: number;
    failed: number;
  };
}

export interface WorktreeBootstrapConfig {
  sharedDirectories: string[];
  sharedDirectoryMode: WorktreeSharedDirectoryMode;
}

export function createEmptyWorktreeBootstrapReport(): WorktreeBootstrapReport {
  return {
    includeFile: { present: false, declaredEntries: 0 },
    entries: [],
    warnings: [],
    counts: { copied: 0, linked: 0, skipped: 0, failed: 0 },
  };
}

export function summarizeWorktreeBootstrapReport(
  report: WorktreeBootstrapReport,
): WorktreeBootstrapReport {
  const counts = { copied: 0, linked: 0, skipped: 0, failed: 0 };
  for (const entry of report.entries) {
    counts[entry.status] += 1;
  }
  return { ...report, counts };
}
