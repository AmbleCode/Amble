// Portions Copyright (c) 2026 Lovecast Inc. MIT License. See README.md.
export { prepareWorktreeBootstrap, type PrepareWorktreeBootstrapOptions } from "./bootstrap.js";
export { formatWorktreeBootstrapReport } from "./summary.js";
export { WorktreeBootstrapFenceError, type WorktreeBootstrapAssertCurrent } from "./fence.js";
export {
  prepareSharedDirectories,
  readWorktreeBootstrapConfig,
  type NormalizedWorktreeBootstrapConfig,
} from "./shared-directories.js";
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
  MAX_WORKTREE_SHARED_DIRECTORIES,
  createEmptyWorktreeBootstrapReport,
  summarizeWorktreeBootstrapReport,
} from "./types.js";
