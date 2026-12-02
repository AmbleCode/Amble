import { execFile, execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { GitCommandOptions } from "../../../utils/run-git-command.js";
import {
  GIT_MAINTENANCE_COMMANDS,
  RepositoryMaintenance,
  type GitMaintenancePorts,
} from "./maintenance.js";

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@t",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@t",
    },
  });
}

async function repository(options: { packed?: boolean } = {}) {
  const base = await realpath(await mkdtemp(path.join(os.tmpdir(), "amble-maint-")));
  dirs.push(base);
  const root = path.join(base, "repo");
  await mkdir(root);
  git(root, "init", "-q", "-b", "main");
  await writeFile(path.join(root, "a.txt"), "a");
  git(root, "add", ".");
  git(root, "commit", "-q", "-m", "init");
  for (let i = 0; i < 12; i++) {
    git(root, "branch", `b${i}`);
    git(root, "tag", `t${i}`);
  }
  // Typical repositories already have a pack; incremental-repack refuses a pack-less one.
  if (options.packed !== false) git(root, "repack", "-q", "-d");
  git(root, "worktree", "add", "-q", "--detach", path.join(base, "wt"));
  await writeFile(path.join(root, "a.txt"), "stashed");
  git(root, "stash");
  return { base, root };
}

// The production runner needs the packaged job helper; real Git is used directly here.
const execFileAsync = promisify(execFile);
const directGit: GitMaintenancePorts["runGit"] = async (args, options) => {
  const { stdout, stderr } = await execFileAsync("git", args, {
    cwd: options.cwd,
    signal: options.signal,
    encoding: "utf8",
  });
  return { stdout, stderr, truncated: false, exitCode: 0, signal: null };
};

function ports(root: string, overrides: Partial<GitMaintenancePorts> = {}): GitMaintenancePorts {
  return {
    authorize: async () => true,
    resolveWorkspace: async () => ({ cwd: root, repositoryRoot: root }),
    runGit: directGit,
    ...overrides,
  };
}

async function settle(maintenance: RepositoryMaintenance) {
  for (let i = 0; i < 200; i++) {
    const view = await maintenance.handle("w", { action: "status" });
    if (view.state !== "running") return view;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("maintenance did not settle");
}

const confirmed = (repositoryPath: string) => ({
  action: "run" as const,
  confirmation: { repositoryPath, commands: [...GIT_MAINTENANCE_COMMANDS] },
});

describe("repository maintenance", () => {
  test("the command allowlist is exactly the three reviewed commands", () => {
    expect(GIT_MAINTENANCE_COMMANDS).toEqual([
      "git pack-refs --all",
      "git worktree prune",
      "git maintenance run --task=loose-objects --task=incremental-repack",
    ]);
    for (const command of GIT_MAINTENANCE_COMMANDS)
      expect(command).not.toMatch(/\bgc\b|aggressive|--prune|--force|branch|reflog|stash/u);
  });

  test("plan names the repository and commands, measures, and starts nothing", async () => {
    const { root } = await repository();
    const runGit = vi.fn();
    const plan = await new RepositoryMaintenance(ports(root, { runGit })).handle("w", {
      action: "plan",
    });
    expect(plan).toMatchObject({ state: "idle", repositoryPath: root, steps: [] });
    expect(plan.commands).toEqual([...GIT_MAINTENANCE_COMMANDS]);
    expect(plan.before?.mutableEntries).toBeGreaterThan(0);
    // Planning only reads the worktree list; no maintenance command is started.
    for (const [args] of runGit.mock.calls)
      expect(args).toEqual(["worktree", "list", "--porcelain"]);
  });

  test.each([
    ["missing", undefined],
    ["wrong path", { repositoryPath: "/elsewhere", commands: [...GIT_MAINTENANCE_COMMANDS] }],
    [
      "extra command",
      { repositoryPath: "", commands: [...GIT_MAINTENANCE_COMMANDS, "git gc --aggressive"] },
    ],
    ["narrowed commands", { repositoryPath: "", commands: [GIT_MAINTENANCE_COMMANDS[0]] }],
  ])("a run with %s confirmation is refused without launching Git", async (_name, confirmation) => {
    const { root } = await repository();
    const runGit = vi.fn();
    const maintenance = new RepositoryMaintenance(ports(root, { runGit }));
    const fixed =
      confirmation && !confirmation.repositoryPath
        ? { ...confirmation, repositoryPath: root }
        : confirmation;
    await expect(
      maintenance.handle("w", { action: "run", confirmation: fixed }),
    ).rejects.toMatchObject({
      code: "GIT_TOOLS_CONFIRM_REQUIRED",
    });
    expect(runGit).not.toHaveBeenCalled();
  });

  test.each(["plan", "run", "status", "cancel"] as const)(
    "%s is denied without write authority",
    async (action) => {
      const { root } = await repository();
      const runGit = vi.fn();
      const maintenance = new RepositoryMaintenance(
        ports(root, { runGit, authorize: async () => false }),
      );
      await expect(
        maintenance.handle("w", action === "run" ? confirmed(root) : { action }),
      ).rejects.toMatchObject({ code: "GIT_TOOLS_DENIED" });
      expect(runGit).not.toHaveBeenCalled();
    },
  );

  test("metadata that fails the security walk is refused before any Git child", async () => {
    const { root, base } = await repository();
    const foreign = path.join(base, "foreign");
    await mkdir(foreign);
    await symlink(
      foreign,
      path.join(root, ".git", "refs", "escape"),
      process.platform === "win32" ? "junction" : "dir",
    );
    const runGit = vi.fn();
    await expect(
      new RepositoryMaintenance(ports(root, { runGit })).handle("w", confirmed(root)),
    ).rejects.toMatchObject({ code: "GIT_TOOLS_METADATA_DENIED" });
    expect(runGit).not.toHaveBeenCalled();
  });

  test("a confirmed run changes no ref, branch, tag, stash or worktree", async () => {
    const { root, base } = await repository();
    const snapshot = () => ({
      refs: git(root, "for-each-ref", "--format=%(refname) %(objectname)"),
      worktrees: git(root, "worktree", "list", "--porcelain"),
      stashes: git(root, "stash", "list"),
      reflog: git(root, "reflog", "show", "--all"),
    });
    const before = snapshot();
    const maintenance = new RepositoryMaintenance(ports(root));
    await maintenance.handle("w", confirmed(root));
    const done = await settle(maintenance);
    expect(done.state).toBe("completed");
    expect(done.steps.map((step) => step.status)).toEqual(["ok", "ok", "ok"]);
    expect(done.before).not.toBeNull();
    expect(done.after).not.toBeNull();
    expect(snapshot()).toEqual(before);
    expect(await readFile(path.join(base, "wt", "a.txt"), "utf8")).toBe("a");
    // pack-refs moved loose refs into packed-refs without losing any.
    expect(git(root, "branch", "--list").split("\n").filter(Boolean)).toHaveLength(13);
  });

  test("only one job runs per repository and cancel stops it", async () => {
    const { root } = await repository();
    const started: GitCommandOptions[] = [];
    const blocked = (options: GitCommandOptions) =>
      new Promise<never>((_resolve, reject) => {
        started.push(options);
        options.signal?.addEventListener("abort", () => reject(new Error("aborted")), {
          once: true,
        });
      });
    const runGit = vi.fn((_args: string[], options: GitCommandOptions) => blocked(options));
    const maintenance = new RepositoryMaintenance(ports(root, { runGit }));
    const first = await maintenance.handle("w", confirmed(root));
    expect(first.state).toBe("running");
    // A second session for the same repository joins the running job.
    const second = await new RepositoryMaintenance(ports(root, { runGit })).handle(
      "w",
      confirmed(root),
    );
    expect(second.state).toBe("running");
    await vi.waitFor(() => expect(started).toHaveLength(1));
    expect(runGit).toHaveBeenCalledTimes(1);
    expect(started[0]).toMatchObject({ cwd: root, ownProcessTree: true });
    const cancelled = await maintenance.handle("w", { action: "cancel" });
    expect(["running", "cancelled"]).toContain(cancelled.state);
    const done = await settle(maintenance);
    expect(done.state).toBe("cancelled");
    expect(done.steps.map((step) => step.status)).toEqual(["skipped", "skipped", "skipped"]);
    expect(runGit).toHaveBeenCalledTimes(1);
  });

  test("a failing step stops the run and reports a safe code", async () => {
    const { root } = await repository();
    const runGit = vi.fn().mockRejectedValue(new Error("C:/private/path leaked"));
    const maintenance = new RepositoryMaintenance(ports(root, { runGit }));
    await maintenance.handle("w", confirmed(root));
    const done = await settle(maintenance);
    expect(done).toMatchObject({ state: "failed", failureCode: "GIT_TOOLS_MAINTENANCE_FAILED" });
    expect(done.steps.map((step) => step.status)).toEqual(["failed", "skipped", "skipped"]);
    expect(JSON.stringify(done)).not.toContain("leaked");
  });

  test("a repository with no packs skips incremental-repack and still completes with counts", async () => {
    const { root } = await repository({ packed: false });
    const maintenance = new RepositoryMaintenance(ports(root));
    await maintenance.handle("w", confirmed(root));
    const done = await settle(maintenance);
    expect(done.state).toBe("completed");
    expect(done.failureCode).toBeUndefined();
    expect(done.steps.slice(0, 2).map((step) => step.status)).toEqual(["ok", "ok"]);
    expect(["ok", "skipped"]).toContain(done.steps[2].status);
    expect(done.before).not.toBeNull();
    expect(done.after).not.toBeNull();
  });

  test("the plan counts linked worktrees whose folder is missing without removing them", async () => {
    const { root, base } = await repository();
    expect(
      (await new RepositoryMaintenance(ports(root)).handle("w", { action: "plan" }))
        .prunableWorktrees,
    ).toBe(0);
    await rm(path.join(base, "wt"), { recursive: true, force: true });
    const plan = await new RepositoryMaintenance(ports(root)).handle("w", { action: "plan" });
    expect(plan.prunableWorktrees).toBe(1);
    expect(git(root, "worktree", "list", "--porcelain")).toContain("prunable");
    expect(git(root, "branch", "--list")).toContain("b0");
  });
});
