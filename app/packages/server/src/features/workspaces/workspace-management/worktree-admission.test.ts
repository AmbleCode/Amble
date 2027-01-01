// Independent regression coverage for worktree creation admission.
// This file owns only tests; creation and bootstrap implementation are root-owned.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveGitProcessPolicy } from "../../../utils/git-process-scheduler.js";
import { configureGitProcessPolicy, runGitCommand } from "../../../utils/run-git-command.js";
import { computeWorktreePath, createWorktree } from "../../../utils/worktree.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let root: string;
let repoDir: string;
let paseoHome: string;

function git(args: string[]): string {
  return execFileSync("git", ["-c", "commit.gpgsign=false", ...args], {
    cwd: repoDir,
    encoding: "utf8",
    stdio: "pipe",
  }).trim();
}

function createBranchWorktree(options: {
  slug: string;
  branchName: string;
  assertCurrent?(): void;
  signal?: AbortSignal;
}) {
  return createWorktree({
    cwd: repoDir,
    worktreeSlug: options.slug,
    source: { kind: "branch-off", baseBranch: "main", branchName: options.branchName },
    runSetup: false,
    paseoHome,
    ...(options.assertCurrent ? { assertCurrent: options.assertCurrent } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });
}

describe("workspace worktree creation admission", () => {
  beforeEach(() => {
    root = realpathSync(createTempDirSync("amble-worktree-admission-", { cleanup: "manual" }));
    repoDir = join(root, "repo");
    paseoHome = join(root, "home");
    mkdirSync(repoDir, { recursive: true });
    git(["init", "-b", "main"]);
    git(["config", "user.email", "test@test.com"]);
    git(["config", "user.name", "Test"]);
    writeFileSync(join(repoDir, "file.txt"), "hello\n");
    git(["add", "."]);
    git(["commit", "-m", "initial"]);
  });

  afterEach(() => {
    // The policy is process-global; restore it even when a test fails.
    configureGitProcessPolicy(resolveGitProcessPolicy({ env: process.env }));
    removeTempDirSync(root);
  });

  it("refuses a queued worktree add when admission turns stale before spawn", async () => {
    configureGitProcessPolicy({ maxProcessConcurrency: 1, maxProcessesPerSecond: 1 });
    await runGitCommand(["rev-parse", "HEAD"], { cwd: repoDir });

    const slug = "stale-admission";
    const worktreePath = await computeWorktreePath(repoDir, slug, paseoHome);
    // The source checkout root's parent is created just before `git worktree add`.
    // Turning the fence stale at that point proves the queued add is rechecked at
    // admission rather than only at the start of the workflow.
    const createdParent = dirname(worktreePath);
    const revoked = new Error("project admission turned stale");

    const creation = createBranchWorktree({
      slug,
      branchName: slug,
      assertCurrent: () => {
        if (existsSync(createdParent)) throw revoked;
      },
    });

    await expect(creation).rejects.toBe(revoked);
    expect(git(["branch", "--list", slug])).toBe("");
    expect(existsSync(worktreePath)).toBe(false);
    const listed = git(["worktree", "list", "--porcelain"]).replaceAll("\\", "/").toLowerCase();
    expect(listed).not.toContain(worktreePath.replaceAll("\\", "/").toLowerCase());
  });

  it("cancels a queued creation without creating a branch or worktree", async () => {
    configureGitProcessPolicy({ maxProcessConcurrency: 1, maxProcessesPerSecond: 1 });
    await runGitCommand(["rev-parse", "HEAD"], { cwd: repoDir });

    const slug = "cancelled-admission";
    const worktreePath = await computeWorktreePath(repoDir, slug, paseoHome);
    const controller = new AbortController();
    const creation = createBranchWorktree({
      slug,
      branchName: slug,
      signal: controller.signal,
    });

    // Let the source-plan Git work queue behind the active throttle window.
    await new Promise<void>((resolve) => setImmediate(resolve));
    controller.abort();

    await expect(creation).rejects.toMatchObject({ name: "AbortError" });
    expect(git(["branch", "--list", slug])).toBe("");
    expect(existsSync(worktreePath)).toBe(false);
  });

  it("rolls back only its own worktree when bootstrap is revoked mid-preparation", async () => {
    writeFileSync(join(repoDir, ".gitignore"), "first/\nsecond/\n");
    for (const directory of ["first", "second"]) {
      mkdirSync(join(repoDir, directory));
      writeFileSync(join(repoDir, directory, "entry"), "base\n");
    }
    writeFileSync(
      join(repoDir, "paseo.json"),
      JSON.stringify({
        worktree: { sharedDirectories: ["first", "second"], sharedDirectoryMode: "copy" },
      }),
    );
    git(["add", ".gitignore"]);
    git(["commit", "-m", "ignore local files"]);

    const unrelated = await createBranchWorktree({
      slug: "kept-worktree",
      branchName: "kept-worktree",
    });

    const slug = "revoked-bootstrap";
    const worktreePath = await computeWorktreePath(repoDir, slug, paseoHome);
    const revoked = new Error("workspace archived during bootstrap");

    await expect(
      createBranchWorktree({
        slug,
        branchName: slug,
        // `first/entry` exists only after the first share has been copied, so the fence
        // turns stale inside `prepareWorktreeBootstrap`, not before it starts.
        assertCurrent: () => {
          if (existsSync(join(worktreePath, "first", "entry"))) throw revoked;
        },
      }),
    ).rejects.toBe(revoked);

    expect(existsSync(worktreePath)).toBe(false);
    expect(existsSync(join(unrelated.worktreePath, "file.txt"))).toBe(true);
    expect(readFileSync(join(unrelated.worktreePath, "first", "entry"), "utf8")).toBe("base\n");
    expect(git(["branch", "--list", "kept-worktree"])).toContain("kept-worktree");
  });

  it("keeps an unrelated concurrent caller unchanged when another caller is revoked", async () => {
    configureGitProcessPolicy({ maxProcessConcurrency: 1, maxProcessesPerSecond: 10000 });
    const revoked = new Error("caller was revoked");

    const failing = createBranchWorktree({
      slug: "caller-revoked",
      branchName: "caller-revoked",
      assertCurrent: () => {
        throw revoked;
      },
    });
    const healthy = createBranchWorktree({
      slug: "caller-healthy",
      branchName: "caller-healthy",
    });

    const results = await Promise.allSettled([failing, healthy]);
    expect(results[0]?.status).toBe("rejected");
    if (results[0]?.status === "rejected") expect(results[0].reason).toBe(revoked);
    expect(results[1]?.status).toBe("fulfilled");

    const healthyPath = await computeWorktreePath(repoDir, "caller-healthy", paseoHome);
    expect(existsSync(join(healthyPath, "file.txt"))).toBe(true);
    expect(git(["branch", "--list", "caller-healthy"])).toContain("caller-healthy");

    const revokedPath = await computeWorktreePath(repoDir, "caller-revoked", paseoHome);
    expect(existsSync(revokedPath)).toBe(false);
    expect(git(["branch", "--list", "caller-revoked"])).toBe("");
  });
});
