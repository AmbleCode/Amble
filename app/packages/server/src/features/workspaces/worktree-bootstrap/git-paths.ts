// Portions Copyright (c) 2026 Lovecast Inc. MIT License, including the submodule retry.
// Amble asks Git for the tracked and ignored sets in bounded batches so one
// include file cannot spawn one Git process per entry.

import { runGitCommand } from "../../../utils/run-git-command.js";

const READ_ONLY_GIT_ENV = { GIT_OPTIONAL_LOCKS: "0" } as const;
const GIT_TIMEOUT_MS = 30_000;
const GIT_MAX_OUTPUT_BYTES = 4 * 1024 * 1024;

export interface GitPathSets {
  tracked: Set<string>;
  ignored: Set<string>;
}

function pathKey(relativePath: string): string {
  const normalized = relativePath.replace(/\\/g, "/");
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

function splitNulSeparated(value: string): string[] {
  return value.split("\u0000").filter((entry) => entry.length > 0);
}

/** Paths under an index entry, including the entry itself. */
export function isTrackedPath(tracked: Set<string>, relativePath: string): boolean {
  const key = pathKey(relativePath);
  if (tracked.has(key)) return true;
  const prefix = `${key}/`;
  for (const trackedPath of tracked) {
    if (trackedPath.startsWith(prefix)) return true;
  }
  return false;
}

export function isIgnoredPath(ignored: Set<string>, relativePath: string): boolean {
  return ignored.has(pathKey(relativePath));
}

async function readTrackedPaths(repoRoot: string, relativePaths: string[]): Promise<Set<string>> {
  const result = await runGitCommand(["ls-files", "-z", "--", ...relativePaths], {
    cwd: repoRoot,
    envOverlay: READ_ONLY_GIT_ENV,
    timeout: GIT_TIMEOUT_MS,
    maxOutputBytes: GIT_MAX_OUTPUT_BYTES,
  });
  return new Set(splitNulSeparated(result.stdout).map(pathKey));
}

async function readIgnoredPaths(repoRoot: string, relativePaths: string[]): Promise<Set<string>> {
  const result = await runGitCommand(["check-ignore", "-z", "--stdin"], {
    cwd: repoRoot,
    envOverlay: READ_ONLY_GIT_ENV,
    input: `${relativePaths.join("\u0000")}\u0000`,
    timeout: GIT_TIMEOUT_MS,
    maxOutputBytes: GIT_MAX_OUTPUT_BYTES,
    // Exit code 1 means "no path matched an ignore rule", which is a normal answer.
    acceptExitCodes: [0, 1],
  });
  return new Set(splitNulSeparated(result.stdout).map(pathKey));
}

/** Git refuses a pathspec beyond a submodule, which fails the whole batch. */
function isInsideSubmodule(submodulePaths: readonly string[], relativePath: string): boolean {
  const key = pathKey(relativePath);
  return submodulePaths.some((submodule) => key === submodule || key.startsWith(`${submodule}/`));
}

async function readSubmodulePaths(repoRoot: string): Promise<string[]> {
  try {
    const result = await runGitCommand(
      ["config", "--file", ".gitmodules", "-z", "--get-regexp", "^submodule\\..*\\.path$"],
      {
        cwd: repoRoot,
        envOverlay: READ_ONLY_GIT_ENV,
        timeout: GIT_TIMEOUT_MS,
        maxOutputBytes: GIT_MAX_OUTPUT_BYTES,
        acceptExitCodes: [0, 1],
      },
    );
    // Each record is `key\nvalue`; the value is the submodule's repo-relative path.
    return splitNulSeparated(result.stdout)
      .map((record) => pathKey(record.slice(record.indexOf("\n") + 1)))
      .filter((submodulePath) => submodulePath.length > 0);
  } catch {
    return [];
  }
}

async function readBatch(repoRoot: string, relativePaths: string[]): Promise<GitPathSets> {
  const [tracked, ignored] = await Promise.all([
    readTrackedPaths(repoRoot, relativePaths),
    readIgnoredPaths(repoRoot, relativePaths),
  ]);
  return { tracked, ignored };
}

/**
 * Read Git's tracked and ignored sets for the requested repo-relative paths.
 * A Git failure propagates so the caller can report one `bootstrap_failed`
 * warning instead of guessing that every entry is untracked.
 *
 * One exception: Git rejects the whole batch for a
 * single path inside a submodule. After such a failure those paths are set aside
 * and the rest is read again. A set-aside path is neither tracked nor ignored, so
 * the caller reports it as not ignored and never copies it.
 */
export async function readGitPathSets(
  repoRoot: string,
  relativePaths: string[],
): Promise<GitPathSets> {
  if (relativePaths.length === 0) {
    return { tracked: new Set(), ignored: new Set() };
  }
  try {
    return await readBatch(repoRoot, relativePaths);
  } catch (error) {
    const submodulePaths = await readSubmodulePaths(repoRoot);
    const checkable = relativePaths.filter((entry) => !isInsideSubmodule(submodulePaths, entry));
    if (submodulePaths.length === 0 || checkable.length === relativePaths.length) throw error;
    if (checkable.length === 0) return { tracked: new Set(), ignored: new Set() };
    return readBatch(repoRoot, checkable);
  }
}
