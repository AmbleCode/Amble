// Portions Copyright (c) 2026 Lovecast Inc. MIT License. Orchestration and reporting
// are Amble-specific; see README.md for the conventions and limits.

import { realpath } from "node:fs/promises";
import {
  copyInspectedSource,
  inspectCopySource,
  inspectDestination,
  inspectSourceKind,
  resolveWorktreeBootstrapDeps,
  type WorktreeBootstrapDeps,
} from "./filesystem.js";
import {
  assertWorktreeBootstrapCurrent,
  unwrapWorktreeBootstrapFenceError,
  type WorktreeBootstrapAssertCurrent,
} from "./fence.js";
import { isIgnoredPath, isTrackedPath, readGitPathSets } from "./git-paths.js";
import { parseWorktreeIncludeEntries, readWorktreeIncludeFile } from "./include-file.js";
import { prepareSharedDirectories, readWorktreeBootstrapConfig } from "./shared-directories.js";
import {
  createEmptyWorktreeBootstrapReport,
  MAX_WORKTREE_INCLUDE_ENTRIES,
  summarizeWorktreeBootstrapReport,
  type WorktreeBootstrapEntryResult,
  type WorktreeBootstrapReport,
} from "./types.js";

export interface PrepareWorktreeBootstrapOptions {
  /** Primary checkout whose ignored files and shared directories are the source. */
  repoRoot: string;
  /** Newly created worktree that receives copies and links. */
  worktreePath: string;
  /** Parsed project config (`amble.json`/`paseo.json`) or null when absent. */
  projectConfig: unknown;
  deps?: WorktreeBootstrapDeps;
  signal?: AbortSignal;
  /**
   * Current project/session authority fence. The session supplies this check so
   * an archived or revoked workspace cannot keep copying or linking. A rejection
   * aborts bootstrap and is rethrown; it is never downgraded to a warning.
   */
  assertCurrent?: WorktreeBootstrapAssertCurrent;
}

const BOOTSTRAP_FAILED_MESSAGE =
  "Worktree preparation could not read the project's Git state; " +
  "no files were copied and no directories were shared.";

/**
 * Apply declarative worktree preparation to an existing worktree.
 *
 * Copying (`.worktreeinclude`) and sharing (`worktree.sharedDirectories`) stay
 * separate: copies are exclusive source data, shares are one link (or an
 * explicitly configured copy) to a dependency/cache directory. Every refusal is
 * returned as a skipped entry with a reason; this function does not throw for
 * missing files, unsafe paths or failed links, and never overwrites existing data.
 */
export async function prepareWorktreeBootstrap(
  options: PrepareWorktreeBootstrapOptions,
): Promise<WorktreeBootstrapReport> {
  const report = createEmptyWorktreeBootstrapReport();
  const deps = resolveWorktreeBootstrapDeps(options.deps);

  try {
    assertWorktreeBootstrapCurrent(options.assertCurrent);
    const [repoRootReal, worktreeRootReal] = await Promise.all([
      realpath(options.repoRoot),
      realpath(options.worktreePath),
    ]);
    assertWorktreeBootstrapCurrent(options.assertCurrent);

    const includeFile = await readWorktreeIncludeFile(options.repoRoot);
    assertWorktreeBootstrapCurrent(options.assertCurrent);
    if (includeFile.status === "invalid") {
      report.includeFile.present = true;
      report.warnings.push({
        code: "include_file_invalid",
        message: ".worktreeinclude must be a regular file at the repository root; it was ignored.",
      });
    } else if (includeFile.status === "too_large") {
      report.includeFile.present = true;
      report.warnings.push({
        code: "include_file_too_large",
        message: ".worktreeinclude is too large to read; it was ignored.",
      });
    }

    const declarations =
      includeFile.status === "ok" ? parseWorktreeIncludeEntries(includeFile.content) : [];
    report.includeFile.present = includeFile.status !== "missing";
    report.includeFile.declaredEntries = declarations.length;

    let includeDeclarations = declarations;
    if (declarations.length > MAX_WORKTREE_INCLUDE_ENTRIES) {
      includeDeclarations = declarations.slice(0, MAX_WORKTREE_INCLUDE_ENTRIES);
      report.warnings.push({
        code: "include_entry_limit",
        message:
          `.worktreeinclude is limited to ${MAX_WORKTREE_INCLUDE_ENTRIES} entries; ` +
          "the rest were ignored.",
      });
    }

    const normalizedConfig = readWorktreeBootstrapConfig(options.projectConfig);
    report.warnings.push(...normalizedConfig.warnings);

    const acceptedIncludePaths = includeDeclarations
      .map((declaration) => declaration.path)
      .filter((path): path is string => path !== null);
    const gitPaths = await readGitPathSets(repoRootReal, [
      ...acceptedIncludePaths,
      ...normalizedConfig.config.sharedDirectories,
    ]);
    assertWorktreeBootstrapCurrent(options.assertCurrent);

    for (const declaration of includeDeclarations) {
      assertWorktreeBootstrapCurrent(options.assertCurrent);
      if (options.signal?.aborted) {
        report.warnings.push({
          code: "cancelled",
          message: "Worktree preparation stopped before every entry was applied.",
        });
        break;
      }

      if (!declaration.path) {
        report.entries.push({
          path: declaration.raw,
          operation: "copy",
          status: "skipped",
          reason: declaration.rejection ?? "unsafe_path",
        });
        continue;
      }

      report.entries.push(
        await prepareCopyEntry({
          repoRootReal,
          worktreeRootReal,
          relativePath: declaration.path,
          gitPaths,
          deps,
          assertCurrent: options.assertCurrent,
        }),
      );
    }

    if (!options.signal?.aborted) {
      assertWorktreeBootstrapCurrent(options.assertCurrent);
      report.entries.push(
        ...(await prepareSharedDirectories({
          repoRootReal,
          worktreeRootReal,
          config: normalizedConfig.config,
          gitPaths,
          deps,
          assertCurrent: options.assertCurrent,
        })),
      );
    }

    return summarizeWorktreeBootstrapReport(report);
  } catch (error) {
    const fenceError = unwrapWorktreeBootstrapFenceError(error);
    if (fenceError) throw fenceError;
    report.warnings.push({ code: "bootstrap_failed", message: BOOTSTRAP_FAILED_MESSAGE });
    return summarizeWorktreeBootstrapReport(report);
  }
}

async function prepareCopyEntry(options: {
  repoRootReal: string;
  worktreeRootReal: string;
  relativePath: string;
  gitPaths: Awaited<ReturnType<typeof readGitPathSets>>;
  deps: ReturnType<typeof resolveWorktreeBootstrapDeps>;
  assertCurrent?: WorktreeBootstrapAssertCurrent;
}): Promise<WorktreeBootstrapEntryResult> {
  const base = { path: options.relativePath, operation: "copy" as const };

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
  if (isTrackedPath(options.gitPaths.tracked, options.relativePath)) {
    return { ...base, status: "skipped", reason: "tracked_source", kind: sourceKind.kind };
  }
  if (!isIgnoredPath(options.gitPaths.ignored, options.relativePath)) {
    return { ...base, status: "skipped", reason: "not_ignored", kind: sourceKind.kind };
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

  const destination = await inspectDestination({
    worktreeRootReal: options.worktreeRootReal,
    relativePath: options.relativePath,
    assertCurrent: options.assertCurrent,
  });
  assertWorktreeBootstrapCurrent(options.assertCurrent);
  if (!destination.ok) {
    return { ...base, status: "skipped", reason: destination.reason, kind: inspection.kind };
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
