// Portions Copyright (c) 2026 Lovecast Inc. MIT License.
// Amble reads the reviewed list from its existing project config instead of a
// separate hooks file, and reports every refused entry to the caller.

import { join } from "node:path";
import {
  copyInspectedSource,
  inspectCopySource,
  inspectDestination,
  inspectSourceKind,
  linkSharedDirectory,
  type ResolvedWorktreeBootstrapDeps,
} from "./filesystem.js";
import { isIgnoredPath, isTrackedPath, type GitPathSets } from "./git-paths.js";
import { assertWorktreeBootstrapCurrent, type WorktreeBootstrapAssertCurrent } from "./fence.js";
import { describeConfiguredPath, normalizeLiteralRelativePath } from "./paths.js";
import {
  MAX_WORKTREE_SHARED_DIRECTORIES,
  type WorktreeBootstrapConfig,
  type WorktreeBootstrapEntryResult,
  type WorktreeBootstrapWarning,
  type WorktreeSharedDirectoryMode,
} from "./types.js";

export interface NormalizedWorktreeBootstrapConfig {
  config: WorktreeBootstrapConfig;
  warnings: WorktreeBootstrapWarning[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readSharedDirectoryMode(
  value: unknown,
  warnings: WorktreeBootstrapWarning[],
): WorktreeSharedDirectoryMode {
  if (value === undefined) return "link";
  if (value === "link" || value === "copy") return value;
  warnings.push({
    code: "invalid_shared_directory",
    message: 'worktree.sharedDirectoryMode must be "link" or "copy"; using "link".',
  });
  return "link";
}

/**
 * Read the reviewed bootstrap configuration from a parsed project config.
 *
 * Called with `unknown` so the feature keeps working while the protocol schema
 * change is integrated separately. Invalid entries are dropped with a warning;
 * they are never coerced into a filesystem path.
 */
export function readWorktreeBootstrapConfig(
  projectConfig: unknown,
): NormalizedWorktreeBootstrapConfig {
  const warnings: WorktreeBootstrapWarning[] = [];
  const worktree =
    isRecord(projectConfig) && isRecord(projectConfig.worktree) ? projectConfig.worktree : null;

  const mode = readSharedDirectoryMode(worktree?.sharedDirectoryMode, warnings);
  const rawDirectories = worktree?.sharedDirectories;
  if (rawDirectories === undefined) {
    return { config: { sharedDirectories: [], sharedDirectoryMode: mode }, warnings };
  }
  if (!Array.isArray(rawDirectories)) {
    warnings.push({
      code: "invalid_shared_directories",
      message: "worktree.sharedDirectories must be an array of repo-relative directories.",
    });
    return { config: { sharedDirectories: [], sharedDirectoryMode: mode }, warnings };
  }

  if (rawDirectories.length > MAX_WORKTREE_SHARED_DIRECTORIES) {
    warnings.push({
      code: "shared_directory_limit",
      message:
        `worktree.sharedDirectories is limited to ${MAX_WORKTREE_SHARED_DIRECTORIES} entries; ` +
        "the rest are ignored.",
    });
  }

  const seen = new Set<string>();
  const sharedDirectories: string[] = [];
  for (const rawDirectory of rawDirectories.slice(0, MAX_WORKTREE_SHARED_DIRECTORIES)) {
    if (typeof rawDirectory !== "string") {
      warnings.push({
        code: "invalid_shared_directory",
        path: describeConfiguredPath(rawDirectory),
        message: "Each worktree.sharedDirectories entry must be a string.",
      });
      continue;
    }
    const decision = normalizeLiteralRelativePath(rawDirectory);
    if (!decision.ok) {
      warnings.push({
        code: "invalid_shared_directory",
        path: describeConfiguredPath(rawDirectory),
        message:
          decision.reason === "unsupported_glob"
            ? "Shared directories must be literal paths; globs and negation are not supported."
            : "Shared directories must be relative paths inside the project " +
              "without parent traversal or .git.",
      });
      continue;
    }
    if (seen.has(decision.path)) continue;
    seen.add(decision.path);
    sharedDirectories.push(decision.path);
  }

  return { config: { sharedDirectories, sharedDirectoryMode: mode }, warnings };
}

/**
 * Prepare reviewed shared dependency/cache directories.
 *
 * Link mode creates one directory link (junction on Windows). A refused link is
 * reported as `link_failed`; it never silently falls back to a copy, because a
 * dependency tree may be large and sharing and copying have different semantics.
 * Copy mode is an explicit alternative for platforms or volumes where a link is
 * not available.
 */
export async function prepareSharedDirectories(options: {
  repoRootReal: string;
  worktreeRootReal: string;
  config: WorktreeBootstrapConfig;
  gitPaths: GitPathSets;
  deps: ResolvedWorktreeBootstrapDeps;
  assertCurrent?: WorktreeBootstrapAssertCurrent;
}): Promise<WorktreeBootstrapEntryResult[]> {
  const results: WorktreeBootstrapEntryResult[] = [];

  for (const relativePath of options.config.sharedDirectories) {
    assertWorktreeBootstrapCurrent(options.assertCurrent);
    const mode = options.config.sharedDirectoryMode;
    const outcome = await prepareSharedDirectory({ ...options, relativePath, mode });
    results.push(outcome);
  }

  return results;
}

async function prepareSharedDirectory(options: {
  repoRootReal: string;
  worktreeRootReal: string;
  gitPaths: GitPathSets;
  deps: ResolvedWorktreeBootstrapDeps;
  assertCurrent?: WorktreeBootstrapAssertCurrent;
  relativePath: string;
  mode: WorktreeSharedDirectoryMode;
}): Promise<WorktreeBootstrapEntryResult> {
  const base = {
    path: options.relativePath,
    operation: "share" as const,
    mode: options.mode,
  };

  const sourceKind = await inspectSourceKind({
    repoRootReal: options.repoRootReal,
    sourceRelativePath: options.relativePath,
  });
  assertWorktreeBootstrapCurrent(options.assertCurrent);
  if (!sourceKind.ok) {
    return {
      ...base,
      status: "skipped",
      reason: sourceKind.reason,
      ...(sourceKind.kind ? { kind: sourceKind.kind } : {}),
    };
  }
  if (sourceKind.kind !== "directory") {
    return { ...base, status: "skipped", reason: "unsupported_type", kind: sourceKind.kind };
  }
  if (isTrackedPath(options.gitPaths.tracked, options.relativePath)) {
    return { ...base, status: "skipped", reason: "tracked_source", kind: "directory" };
  }
  if (!isIgnoredPath(options.gitPaths.ignored, options.relativePath)) {
    return { ...base, status: "skipped", reason: "not_ignored", kind: "directory" };
  }

  const destination = await inspectDestination({
    worktreeRootReal: options.worktreeRootReal,
    relativePath: options.relativePath,
    assertCurrent: options.assertCurrent,
  });
  assertWorktreeBootstrapCurrent(options.assertCurrent);
  if (!destination.ok) {
    return {
      ...base,
      status: "skipped",
      reason: destination.reason,
      kind: "directory",
    };
  }

  if (options.mode === "link") {
    const targetPath = join(
      options.repoRootReal,
      ...options.relativePath.split("/").filter((segment) => segment.length > 0),
    );
    const linked = await linkSharedDirectory({
      targetPath,
      destinationPath: destination.destinationPath,
      deps: options.deps,
      assertCurrent: options.assertCurrent,
    });
    return linked.status === "linked"
      ? { ...base, status: "linked", kind: "directory" }
      : { ...base, status: "skipped", reason: linked.reason, kind: "directory" };
  }

  const inspection = await inspectCopySource({
    repoRootReal: options.repoRootReal,
    sourceRelativePath: options.relativePath,
  });
  assertWorktreeBootstrapCurrent(options.assertCurrent);
  if (!inspection.ok) {
    return {
      ...base,
      status: inspection.reason === "copy_failed" ? "failed" : "skipped",
      reason: inspection.reason,
      ...(inspection.kind ? { kind: inspection.kind } : {}),
    };
  }
  const copied = await copyInspectedSource({
    repoRootReal: options.repoRootReal,
    sourceRelativePath: options.relativePath,
    destinationPath: destination.destinationPath,
    inspection,
    deps: options.deps,
    assertCurrent: options.assertCurrent,
  });
  return copied.status === "copied"
    ? { ...base, status: "copied", kind: copied.kind }
    : {
        ...base,
        status: copied.status,
        reason: copied.reason,
        ...(copied.kind ? { kind: copied.kind } : {}),
      };
}
