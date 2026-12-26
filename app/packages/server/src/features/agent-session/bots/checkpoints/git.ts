import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { runGitCommand } from "../../../../utils/run-git-command.js";
import {
  gitCommandWritesWorkingTree,
  runGitWithoutFollowingLinks,
} from "../../../../utils/worktree-links.js";

const run = promisify(execFile);

export interface GitRunOptions {
  gitDir: string;
  workTree?: string;
  cwd?: string;
  maxBuffer?: number;
}

export interface GitResult {
  code: number;
  stdout: string;
  stderr: string;
}

/**
 * Runs the host's own git binary against an explicit `--git-dir`. Every call passes the shadow
 * directory, so the project's `.git` is never discovered or written. `allowFailure` covers
 * porcelain commands whose non-zero exit is an answer (`diff --quiet`, `merge-base`).
 */
export async function runGit(
  args: readonly string[],
  options: GitRunOptions & { allowFailure?: boolean },
): Promise<GitResult> {
  const { workTree } = options;
  const spawn = () => spawnGit(args, options);
  if (process.platform !== "win32" || !workTree || !gitCommandWritesWorkingTree(args))
    return spawn();
  return runGitWithoutFollowingLinks(
    args,
    { cwd: workTree, workTree, runGit: runGitCommand },
    spawn,
  );
}

async function spawnGit(
  args: readonly string[],
  options: GitRunOptions & { allowFailure?: boolean },
): Promise<GitResult> {
  const command = [
    "--git-dir",
    options.gitDir,
    ...(options.workTree ? ["--work-tree", options.workTree] : []),
    "-c",
    "core.hooksPath=",
    "-c",
    "commit.gpgSign=false",
    ...args,
  ];
  try {
    const result = await run("git", command, {
      cwd: options.cwd,
      maxBuffer: options.maxBuffer ?? 32 * 1024 * 1024,
      windowsHide: true,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
        GIT_OPTIONAL_LOCKS: "0",
        // A user global config must not change identity, hooks, signing or templates here.
        GIT_CONFIG_GLOBAL: options.gitDir.includes(".git")
          ? `${options.gitDir}.no-global-config`
          : `${options.gitDir}/.no-global-config`,
        GIT_CONFIG_NOSYSTEM: "1",
        LC_ALL: "C",
      },
    });
    return { code: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const failed = error as { code?: number | string; stdout?: string; stderr?: string };
    if (options.allowFailure)
      return {
        code: typeof failed.code === "number" ? failed.code : 1,
        stdout: failed.stdout ?? "",
        stderr: failed.stderr ?? String(error),
      };
    throw error;
  }
}

export function nulList(value: string): string[] {
  return value.split("\0").filter((entry) => entry.length > 0);
}
