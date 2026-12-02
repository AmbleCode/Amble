import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import type { Logger } from "pino";

export function testLogger(): Logger {
  const logger = {
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
    debug: () => undefined,
    trace: () => undefined,
    fatal: () => undefined,
    child: () => logger,
  };
  return logger as unknown as Logger;
}

export async function ownedTempDir(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

export async function removeOwnedTempDir(dir: string, prefix: string): Promise<void> {
  const resolved = resolve(dir);
  const temp = resolve(tmpdir());
  if (!resolved.startsWith(temp + sep) || !basename(resolved).startsWith(prefix)) {
    throw new Error("Refusing to clean a fixture outside the owned temp root");
  }
  await rm(resolved, { recursive: true, force: true });
}

export interface RealRepoFixture {
  root: string;
  repoRoot: string;
  cleanWorktree: string;
  dirtyWorktree: string;
}

/**
 * A real local repository with two linked worktrees. Tests still inject Git
 * evidence, so they do not depend on the machine's Git configuration beyond
 * creating the fixture. The files on disk are real and are what the size walk
 * measures.
 */
export async function createRealRepoFixture(
  prefix = "amble-cleanup-repo-",
): Promise<RealRepoFixture> {
  const root = await ownedTempDir(prefix);
  const repoRoot = join(root, "shop");
  const cleanWorktree = join(root, "shop-clean");
  const dirtyWorktree = join(root, "shop-dirty");
  await mkdir(repoRoot);
  git(repoRoot, ["init", "-q"]);
  git(repoRoot, ["config", "user.email", "cleanup-fixture@example.test"]);
  git(repoRoot, ["config", "user.name", "Cleanup Fixture"]);
  await writeFile(join(repoRoot, "package.json"), '{"name":"shop"}\n');
  await mkdir(join(repoRoot, "src"));
  await writeFile(join(repoRoot, "src", "index.ts"), "export const shop = true;\n");
  git(repoRoot, ["add", "."]);
  git(repoRoot, ["commit", "-q", "-m", "fixture"]);
  git(repoRoot, ["worktree", "add", "-q", "-b", "topic/clean", cleanWorktree, "HEAD"]);
  git(repoRoot, ["worktree", "add", "-q", "-b", "topic/dirty", dirtyWorktree, "HEAD"]);
  await writeFile(join(dirtyWorktree, "draft.txt"), "uncommitted work\n");
  return { root, repoRoot, cleanWorktree, dirtyWorktree };
}

function git(cwd: string, args: string[]): void {
  execFileSync("git", args, { cwd, stdio: "ignore" });
}
