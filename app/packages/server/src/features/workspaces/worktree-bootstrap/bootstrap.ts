// Portions Copyright (c) 2026 Lovecast Inc. MIT License. Orchestration and reporting
// are Amble-specific; see README.md for the conventions and limits.

import { realpath } from "node:fs/promises";
import { resolveWorktreeBootstrapDeps, type WorktreeBootstrapDeps } from "./filesystem.js";
import {
  assertWorktreeBootstrapCurrent,
  unwrapWorktreeBootstrapFenceError,
  type WorktreeBootstrapAssertCurrent,
} from "./fence.js";
import { readGitPathSets } from "./git-paths.js";
import { prepareSharedDirectories, readWorktreeBootstrapConfig } from "./shared-directories.js";
import {
  createEmptyWorktreeBootstrapReport,
  summarizeWorktreeBootstrapReport,
  type WorktreeBootstrapReport,
} from "./types.js";

export interface PrepareWorktreeBootstrapOptions {
  /** Primary checkout whose shared directories are the source. */
  repoRoot: string;
  /** Newly created worktree that receives links or copies. */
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
  "Worktree preparation could not read the project's Git state; " + "no directories were shared.";

/**
 * Apply declarative worktree preparation to an existing worktree.
 *
 * A share is one link (or an explicitly configured copy) to a dependency/cache
 * directory listed in `worktree.sharedDirectories`. `.worktreeinclude` files are
 * copied by the bundled `worktree-include` plugin, not here. Every refusal is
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

    const normalizedConfig = readWorktreeBootstrapConfig(options.projectConfig);
    report.warnings.push(...normalizedConfig.warnings);

    const gitPaths = await readGitPathSets(repoRootReal, normalizedConfig.config.sharedDirectories);
    assertWorktreeBootstrapCurrent(options.assertCurrent);

    if (options.signal?.aborted) {
      report.warnings.push({
        code: "cancelled",
        message: "Worktree preparation stopped before every entry was applied.",
      });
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
