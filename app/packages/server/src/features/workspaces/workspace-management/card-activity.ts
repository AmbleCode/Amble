import { execFile } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { WorkspaceBoardCardActivityPort } from "../../work-tracking/workspace-board/index.js";
import type { WorkspaceRegistry } from "../../../server/workspace-registry.js";

/** Hard cap for the whole read; the board enforces its own budget on top of this. */
export const CARD_ACTIVITY_GIT_TIMEOUT_MS = 1_500;
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;
const MAX_UNTRACKED_FILES = 200;
const MAX_UNTRACKED_FILE_BYTES = 1024 * 1024;

export interface WorkspaceCardActivityOptions {
  workspaces: Pick<WorkspaceRegistry, "get">;
  /** Overridable for tests; defaults to `git` on PATH. */
  gitBinary?: string;
  timeoutMs?: number;
}

/**
 * Git-backed card activity: line and file counts of the workspace against the repository
 * base branch. Read-only. Any failure, timeout or non-repository yields `null` (the board
 * then marks that card `unavailable`); it never throws. No pull request or agent fields.
 */
export function createWorkspaceCardActivityPort(
  options: WorkspaceCardActivityOptions,
): WorkspaceBoardCardActivityPort {
  const git = options.gitBinary ?? "git";
  const timeoutMs = options.timeoutMs ?? CARD_ACTIVITY_GIT_TIMEOUT_MS;

  return {
    async read({ projectId, workspaceId, signal }) {
      try {
        const workspace = await options.workspaces.get(workspaceId);
        if (!workspace || workspace.archivedAt || workspace.projectId !== projectId) return null;
        const deadline = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
        const run = (args: string[]) => runGit({ git, cwd: workspace.cwd, args, signal: deadline });

        const base = await detectBaseBranch(run);
        if (!base) return null;
        // Prefer the fork point so a base that moved on does not look like deleted lines.
        const mergeBase = (await run(["merge-base", base, "HEAD"]).catch(() => null))?.trim();
        const numstat = await run([
          "diff",
          "--numstat",
          "--no-renames",
          "--no-ext-diff",
          "--no-textconv",
          mergeBase || base,
          "--",
        ]);
        const diff = parseNumstat(numstat);
        // `git diff` ignores untracked files, which is most of what a fresh worktree adds.
        const untracked = await readUntracked(workspace.cwd, run);
        return {
          diff: {
            added: diff.added + untracked.added,
            removed: diff.removed,
            files: diff.files + untracked.files,
            comparisonBranch: base.slice(0, 200),
          },
        };
      } catch {
        return null;
      }
    },
  };
}

async function detectBaseBranch(run: (args: string[]) => Promise<string>): Promise<string | null> {
  try {
    const ref = (await run(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"])).trim();
    if (ref) {
      await run(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
      return ref;
    }
  } catch {
    // No origin/HEAD; fall through to local names.
  }
  for (const name of ["main", "master"]) {
    try {
      await run(["rev-parse", "--verify", "--quiet", `refs/heads/${name}^{commit}`]);
      return name;
    } catch {
      // Try the next conventional name.
    }
  }
  return null;
}

async function readUntracked(
  cwd: string,
  run: (args: string[]) => Promise<string>,
): Promise<{ added: number; files: number }> {
  const listing = await run(["ls-files", "--others", "--exclude-standard"]);
  const paths = listing
    .split(/\r?\n/)
    .filter((entry) => entry.length > 0)
    .slice(0, MAX_UNTRACKED_FILES);
  let added = 0;
  let files = 0;
  for (const relative of paths) {
    try {
      const absolute = path.join(cwd, relative);
      const stat = statSync(absolute);
      if (!stat.isFile() || stat.size > MAX_UNTRACKED_FILE_BYTES) continue;
      const contents = readFileSync(absolute);
      // A NUL byte means binary; it counts as a file but contributes no lines.
      if (contents.includes(0)) {
        files += 1;
        continue;
      }
      if (contents.length === 0) {
        files += 1;
        continue;
      }
      files += 1;
      let lines = 1;
      for (const byte of contents) if (byte === 10) lines += 1;
      if (contents[contents.length - 1] === 10) lines -= 1;
      added += lines;
    } catch {
      // An unreadable or vanished file simply does not contribute.
    }
  }
  return { added, files };
}

function parseNumstat(output: string): {
  added: number;
  removed: number;
  files: number;
} {
  let added = 0;
  let removed = 0;
  let files = 0;
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [rawAdded, rawRemoved] = line.split("\t");
    if (rawAdded === undefined || rawRemoved === undefined) continue;
    // Binary files report `-`; they count as a changed file but add no lines.
    const fileAdded = rawAdded === "-" ? 0 : Number.parseInt(rawAdded, 10);
    const fileRemoved = rawRemoved === "-" ? 0 : Number.parseInt(rawRemoved, 10);
    if (!Number.isFinite(fileAdded) || !Number.isFinite(fileRemoved)) continue;
    added += fileAdded;
    removed += fileRemoved;
    files += 1;
  }
  return { added, removed, files };
}

function runGit(options: {
  git: string;
  cwd: string;
  args: string[];
  signal: AbortSignal;
}): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      options.git,
      options.args,
      {
        cwd: options.cwd,
        signal: options.signal,
        maxBuffer: MAX_OUTPUT_BYTES,
        windowsHide: true,
      },
      (error, stdout) => {
        if (error) reject(error);
        else resolve(stdout);
      },
    );
  });
}
