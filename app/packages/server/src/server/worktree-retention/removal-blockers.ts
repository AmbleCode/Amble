import { runGitCommand } from "../../utils/run-git-command.js";

type RunGit = (args: string[], cwd: string) => Promise<{ stdout: string }>;

const defaultRunGit: RunGit = (args, cwd) =>
  runGitCommand(args, { cwd, envOverlay: { GIT_OPTIONAL_LOCKS: "0" } });

/** Dependency folders Git ignores and a reinstall restores; they never count as local files. */
const REGENERABLE_IGNORED = new Set(["node_modules/"]);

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
      ],
      worktreePath,
    );
    const local = ignored.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !REGENERABLE_IGNORED.has(line));
    if (local.length > 0) return "The worktree holds ignored local files.";
    return null;
  } catch {
    return "Git could not check the worktree.";
  }
}
