import { lstat, readdir, stat } from "node:fs/promises";
import { join } from "node:path";

import { runGitCommand } from "../../utils/run-git-command.js";
import { redirectTarget } from "../../utils/worktree-links.js";

type RunGit = (args: string[], cwd: string) => Promise<{ stdout: string }>;

const defaultRunGit: RunGit = (args, cwd) =>
  runGitCommand(args, { cwd, envOverlay: { GIT_OPTIONAL_LOCKS: "0" } });

/** Dependency folders Git ignores and a reinstall restores; they never count as local files. */
const REGENERABLE_FOLDER = "node_modules";

/** Whether a path is a directory of its own, rather than a link or junction to somewhere else. */
async function isOwnDirectory(path: string): Promise<boolean> {
  const stats = await lstat(path);
  if (!stats.isDirectory()) return false;
  return process.platform !== "win32" || (await redirectTarget(path, stats)) === null;
}

/**
 * Git names a folder instead of its dependency folders when it holds nothing else, so look inside.
 * True when everything below is a dependency folder. Links are never followed.
 */
async function holdsOnlyDependencies(directory: string): Promise<boolean> {
  if (!(await isOwnDirectory(directory))) return false;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.name === REGENERABLE_FOLDER) {
      // A link here is only ever removed itself, so its target needs no look.
      if (entry.isDirectory()) continue;
      if (entry.isSymbolicLink() && (await stat(path)).isDirectory()) continue;
      return false;
    }
    if (!entry.isDirectory() || !(await holdsOnlyDependencies(path))) return false;
  }
  return true;
}

/** Whether an ignored entry, as `git ls-files --directory` names it, can be reinstalled. */
async function isRegenerable(worktreePath: string, entry: string): Promise<boolean> {
  if (!entry.endsWith("/")) return false;
  const segments = entry.slice(0, -1).split("/");
  if (segments.at(-1) === REGENERABLE_FOLDER) return true;
  return holdsOnlyDependencies(join(worktreePath, ...segments));
}

/**
 * Reasons cleanup must leave a worktree alone beyond what the archive guard already refuses
 * (uncommitted changes): commits no remote has, and ignored local files. Null means none found.
 * A Git failure is itself a reason, never a pass.
 */
export async function findWorktreeRemovalBlocker(
  worktreePath: string,
  runGit: RunGit = defaultRunGit,
): Promise<string | null> {
  try {
    const unpushed = await runGit(
      ["log", "--oneline", "-1", "HEAD", "--not", "--remotes"],
      worktreePath,
    );
    if (unpushed.stdout.trim().length > 0) return "The worktree has commits that are not pushed.";

    const ignored = await runGit(
      [
        "ls-files",
        "--others",
        "--ignored",
        "--exclude-standard",
        "--directory",
        "--no-empty-directory",
        "-z",
      ],
      worktreePath,
    );
    for (const entry of ignored.stdout.split("\0")) {
      if (entry && !(await isRegenerable(worktreePath, entry))) {
        return "The worktree holds ignored local files.";
      }
    }
    return null;
  } catch {
    return "Git could not check the worktree.";
  }
}
