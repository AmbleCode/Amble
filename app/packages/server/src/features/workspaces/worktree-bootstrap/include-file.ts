// Portions Copyright (c) 2026 Lovecast Inc. MIT License.
// Amble keeps the same repo-root convention and literal-only subset, and makes
// every skipped line explicit instead of warning on a process console.

import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { normalizeLiteralRelativePath, type LiteralPathRejection } from "./paths.js";
import { MAX_WORKTREE_INCLUDE_FILE_BYTES, WORKTREE_INCLUDE_FILE } from "./types.js";

export interface WorktreeIncludeDeclaration {
  raw: string;
  /** Normalized repo-relative literal path when accepted, otherwise null. */
  path: string | null;
  rejection?: LiteralPathRejection;
}

export type ReadWorktreeIncludeFileResult =
  | { status: "missing" }
  | { status: "invalid" }
  | { status: "too_large" }
  | { status: "ok"; content: string };

/**
 * Parse `.worktreeinclude` lines into accepted literal paths and explicit
 * rejections. Blank lines and `#` comments are ignored; duplicates collapse to
 * the first occurrence. Globs and negation are rejected as `unsupported_glob`.
 */
export function parseWorktreeIncludeEntries(content: string): WorktreeIncludeDeclaration[] {
  const seen = new Set<string>();
  const entries: WorktreeIncludeDeclaration[] = [];

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#")) {
      continue;
    }

    const decision = normalizeLiteralRelativePath(line);
    const dedupeKey = decision.ok ? decision.path : line;
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);

    entries.push(
      decision.ok
        ? { raw: line, path: decision.path }
        : { raw: line, path: null, rejection: decision.reason },
    );
  }

  return entries;
}

/** Read the repo-root include file without following a symlink out of the repo. */
export async function readWorktreeIncludeFile(
  repoRoot: string,
): Promise<ReadWorktreeIncludeFileResult> {
  const includePath = join(repoRoot, WORKTREE_INCLUDE_FILE);
  try {
    const stats = await lstat(includePath);
    if (!stats.isFile()) {
      return { status: "invalid" };
    }
    if (stats.size > MAX_WORKTREE_INCLUDE_FILE_BYTES) {
      return { status: "too_large" };
    }
    return { status: "ok", content: await readFile(includePath, "utf8") };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { status: "missing" };
    }
    return { status: "invalid" };
  }
}
