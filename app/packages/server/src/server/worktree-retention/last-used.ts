import { readFile, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";

async function mtimeMs(path: string): Promise<number | null> {
  try {
    return (await stat(path)).mtimeMs;
  } catch {
    return null;
  }
}

/** The worktree's Git directory: `.git` itself, or the target of a `gitdir:` pointer file. */
async function resolveGitDir(worktreePath: string): Promise<string | null> {
  const dotGit = join(worktreePath, ".git");
  let info;
  try {
    info = await stat(dotGit);
  } catch {
    return null;
  }
  if (info.isDirectory()) return dotGit;
  try {
    const match = /^gitdir:\s*(.+?)\s*$/m.exec(await readFile(dotGit, "utf8"));
    if (!match?.[1]) return null;
    return isAbsolute(match[1]) ? match[1] : resolve(dirname(dotGit), match[1]);
  } catch {
    return null;
  }
}

/**
 * When the worktree was last used, as epoch milliseconds: the newest of its Git HEAD log time
 * (a checkout, commit or reset) and its directory's modified time. Null when neither can be read.
 */
export async function getWorktreeLastUsedAt(path: string): Promise<number | null> {
  const gitDir = await resolveGitDir(path);
  const times = await Promise.all([
    mtimeMs(path),
    gitDir ? mtimeMs(join(gitDir, "logs", "HEAD")) : Promise.resolve(null),
    gitDir ? mtimeMs(join(gitDir, "HEAD")) : Promise.resolve(null),
  ]);
  const known = times.filter((value): value is number => value !== null);
  return known.length > 0 ? Math.max(...known) : null;
}
