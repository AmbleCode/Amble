// Independent regression coverage for cleanup's guarded canonical worktree removal.
// Uses real disposable repositories; the removal implementation remains root-owned.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  getGitCommandMetrics,
  startGitCommandMetrics,
  stopGitCommandMetrics,
} from "../../../utils/run-git-command.js";
import { createWorktree, deletePaseoWorktree } from "../../../utils/worktree.js";

const homes: string[] = [];
let metricsStarted = false;
const originalBytes = Buffer.from("committed baseline\n", "utf8");

afterEach(async () => {
  const ownedHomes = homes.splice(0);
  const ownedTemp = realpathSync(tmpdir());
  for (const home of ownedHomes) {
    const suffix = relative(ownedTemp, home);
    if (
      !suffix ||
      suffix === ".." ||
      suffix.startsWith(`..${sep}`) ||
      isAbsolute(suffix) ||
      !basename(home).startsWith("amble-cleanup-removal-")
    ) {
      throw new Error("Refusing to remove a fixture outside the owned temporary root");
    }
  }
  try {
    if (metricsStarted) {
      metricsStarted = false;
      stopGitCommandMetrics();
    }
  } finally {
    for (const home of ownedHomes) {
      await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  }
});

function git(cwd: string, args: string[]): string {
  return execFileSync("git", ["-c", "commit.gpgsign=false", ...args], {
    cwd,
    encoding: "utf8",
    stdio: "pipe",
  }).trim();
}

async function fixture() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "amble-cleanup-removal-")));
  homes.push(home);
  const repo = join(home, "repo");
  const paseoHome = join(home, "host-home");
  mkdirSync(repo);
  git(repo, ["init", "-b", "main"]);
  git(repo, ["config", "user.email", "cleanup-fixture@example.invalid"]);
  git(repo, ["config", "user.name", "Cleanup fixture"]);
  git(repo, ["config", "core.autocrlf", "false"]);
  const emptyIgnore = join(home, "empty-ignore");
  writeFileSync(emptyIgnore, "");
  git(repo, ["config", "core.excludesFile", emptyIgnore]);
  git(repo, ["config", "core.fsmonitor", "false"]);
  git(repo, ["config", "core.hooksPath", join(home, "no-hooks")]);
  writeFileSync(join(repo, "tracked.txt"), originalBytes);
  git(repo, ["add", "tracked.txt"]);
  git(repo, ["commit", "-m", "initial fixture"]);
  const created = await createWorktree({
    cwd: repo,
    paseoHome,
    worktreeSlug: "cleanup-candidate",
    runSetup: false,
    source: { kind: "branch-off", baseBranch: "main", branchName: "cleanup-candidate" },
  });
  const path = created.worktreePath;
  const admin = git(path, ["rev-parse", "--absolute-git-dir"]);
  const gitFile = readFileSync(join(path, ".git"));
  const backPointer = readFileSync(join(admin, "gitdir"));
  expect(git(path, ["status", "--porcelain=v1", "--untracked-files=all"])).toBe("");
  return { home, repo, paseoHome, path, admin, gitFile, backPointer };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;
type EditKind = "tracked" | "untracked";

function editFor(f: Fixture, kind: EditKind) {
  return {
    path: join(f.path, kind === "tracked" ? "tracked.txt" : "new-untracked.bin"),
    bytes:
      kind === "tracked"
        ? Buffer.from("new tracked edit\nkeep every byte\n", "utf8")
        : Buffer.from([0, 1, 2, 255, 13, 10, 127]),
  };
}

function normalized(path: string) {
  return path.replaceAll("\\", "/").toLowerCase();
}

function expectRetained(f: Fixture, edit: { path: string; bytes: Buffer }) {
  expect(existsSync(f.path)).toBe(true);
  expect(readFileSync(edit.path)).toEqual(edit.bytes);
  expect(existsSync(f.admin)).toBe(true);
  expect(readFileSync(join(f.path, ".git"))).toEqual(f.gitFile);
  expect(readFileSync(join(f.admin, "gitdir"))).toEqual(f.backPointer);
  expect(normalized(git(f.repo, ["worktree", "list", "--porcelain"]))).toContain(
    `worktree ${normalized(f.path)}`,
  );
  expect(readFileSync(join(f.repo, "tracked.txt"))).toEqual(originalBytes);
}

describe("cleanup canonical worktree removal preserves uncommitted changes", () => {
  it.each(["tracked", "untracked"] as const)(
    "refuses guarded removal of %s changes and retains bytes, directory and Git administration",
    async (kind) => {
      const f = await fixture();
      const edit = editFor(f, kind);
      writeFileSync(edit.path, edit.bytes);

      await expect(
        deletePaseoWorktree({
          cwd: f.repo,
          paseoHome: f.paseoHome,
          worktreePath: f.path,
          preserveUncommittedChanges: true,
        }),
      ).rejects.toThrow();

      expectRetained(f, edit);
    },
  );

  it("removes a clean owned worktree through guarded Git removal", async () => {
    const f = await fixture();

    await expect(
      deletePaseoWorktree({
        cwd: f.repo,
        paseoHome: f.paseoHome,
        worktreePath: f.path,
        preserveUncommittedChanges: true,
      }),
    ).resolves.toBeUndefined();

    expect(existsSync(f.path)).toBe(false);
    expect(existsSync(f.admin)).toBe(false);
    expect(normalized(git(f.repo, ["worktree", "list", "--porcelain"]))).not.toContain(
      `worktree ${normalized(f.path)}`,
    );
    expect(readFileSync(join(f.repo, "tracked.txt"))).toEqual(originalBytes);
  });

  it.each(["tracked", "untracked"] as const)(
    "preserves a %s edit introduced at actual Git removal admission after an initially clean scan",
    async (kind) => {
      const f = await fixture();
      const edit = editFor(f, kind);
      let editedAtAdmission = false;
      let statusAtAdmission: string | undefined;
      startGitCommandMetrics();
      metricsStarted = true;

      await expect(
        deletePaseoWorktree({
          cwd: f.repo,
          paseoHome: f.paseoHome,
          worktreePath: f.path,
          preserveUncommittedChanges: true,
          assertCurrent() {
            const current = getGitCommandMetrics().submissions.at(-1);
            if (
              editedAtAdmission ||
              current?.args[0] !== "worktree" ||
              current.args[1] !== "remove"
            )
              return;
            // The canonical owner invokes this after scheduler admission, immediately before spawn.
            // Do not throw here: the real Git command must observe and refuse the late edit.
            statusAtAdmission = git(f.path, ["status", "--porcelain=v1", "--untracked-files=all"]);
            writeFileSync(edit.path, edit.bytes);
            editedAtAdmission = true;
          },
        }),
      ).rejects.toThrow();

      expect(editedAtAdmission).toBe(true);
      expect(statusAtAdmission).toBe("");
      const removed = getGitCommandMetrics().commands.find(
        (command) => command.args[0] === "worktree" && command.args[1] === "remove",
      );
      expect(removed).toMatchObject({ success: false });
      expect(removed?.exitCode).toBeTypeOf("number");
      expect(removed?.exitCode).not.toBe(0);
      expectRetained(f, edit);
    },
  );

  it("keeps a Git-locked worktree after Git refusal instead of falling through to raw removal", async () => {
    const f = await fixture();
    git(f.repo, ["worktree", "lock", f.path, "--reason", "fixture protection"]);

    await expect(
      deletePaseoWorktree({
        cwd: f.repo,
        paseoHome: f.paseoHome,
        worktreePath: f.path,
        preserveUncommittedChanges: true,
      }),
    ).rejects.toThrow();

    expectRetained(f, { path: join(f.path, "tracked.txt"), bytes: originalBytes });
    expect(existsSync(join(f.admin, "locked"))).toBe(true);
  });

  it("requires repository cwd for guarded removal and retains the owned worktree on denial", async () => {
    const f = await fixture();

    await expect(
      deletePaseoWorktree({
        cwd: null,
        paseoHome: f.paseoHome,
        worktreePath: f.path,
        worktreesRoot: dirname(f.path),
        preserveUncommittedChanges: true,
      }),
    ).rejects.toThrow();

    expectRetained(f, { path: join(f.path, "tracked.txt"), bytes: originalBytes });
  });
});
