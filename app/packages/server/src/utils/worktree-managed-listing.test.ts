import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const checked = vi.hoisted(() => [] as string[]);
vi.mock("./worktree-metadata.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./worktree-metadata.js")>();
  return {
    ...actual,
    hasAmbleWorktreeMetadata: async (root: string) => {
      checked.push(root);
      return actual.hasAmbleWorktreeMetadata(root);
    },
  };
});

const { listPaseoWorktrees } = await import("./worktree.js");
const { writePaseoWorktreeMetadata } = await import("./worktree-metadata.js");
const { createTempDirSync, removeTempDirSync } = await import("../test-utils/temp-dir.js");

describe("listPaseoWorktrees with many foreign worktrees", () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) removeTempDirSync(root);
  });

  // Settings > Managed worktrees timed out on a repository with hundreds of hand-made worktrees.
  it("reads the marker only for worktrees that have one", async () => {
    const root = createTempDirSync("amble-managed-list-");
    roots.push(root);
    const repo = join(root, "repo");
    const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, stdio: "pipe" });
    execFileSync("git", ["init", "-b", "main", repo], { stdio: "pipe" });
    git("config", "user.email", "test@example.invalid");
    git("config", "user.name", "Test");
    git("commit", "--allow-empty", "-m", "first");
    for (const name of ["foreign-1", "foreign-2", "foreign-3", "marked"]) {
      git("worktree", "add", "-b", name, join(root, name));
    }
    await writePaseoWorktreeMetadata(join(root, "marked"), { baseRefName: "main" });

    const listed = await listPaseoWorktrees({ cwd: repo, paseoHome: join(root, "home") });

    expect(listed.map((worktree) => worktree.branchName)).toEqual(["marked"]);
    expect(checked).toHaveLength(1);
  });
});
