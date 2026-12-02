// Portions Copyright (c) 2026 Lovecast Inc. MIT License. See README.md.
export { prepareWorktreeBootstrap, type PrepareWorktreeBootstrapOptions } from "./bootstrap.js";
export { formatWorktreeBootstrapReport } from "./summary.js";
export { WorktreeBootstrapFenceError, type WorktreeBootstrapAssertCurrent } from "./fence.js";
export {
  parseWorktreeIncludeEntries,
  readWorktreeIncludeFile,
  type ReadWorktreeIncludeFileResult,
  type WorktreeIncludeDeclaration,
} from "./include-file.js";
export {
  prepareSharedDirectories,
  readWorktreeBootstrapConfig,
  type NormalizedWorktreeBootstrapConfig,
} from "./shared-directories.js";
export { WORKTREE_INCLUDE_FILE } from "./types.js";
export type {
  WorktreeBootstrapConfig,
  WorktreeBootstrapEntryResult,
  WorktreeBootstrapOperation,
  WorktreeBootstrapReport,
  WorktreeBootstrapSkipReason,
  WorktreeBootstrapWarning,
  WorktreeBootstrapWarningCode,
  WorktreeSharedDirectoryMode,
} from "./types.js";
export {
  MAX_WORKTREE_INCLUDE_ENTRIES,
  MAX_WORKTREE_SHARED_DIRECTORIES,
  createEmptyWorktreeBootstrapReport,
  summarizeWorktreeBootstrapReport,
} from "./types.js";
