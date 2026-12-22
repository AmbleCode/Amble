import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { findWorktreeRemovalBlocker } from "./removal-blockers.js";

let root: string;
let repo: string;

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
    cwd,
    stdio: "pipe",
  });
}

function commit(name: string): void {
  writeFileSync(join(repo, name), name);
  git(repo, "add", name);
  git(repo, "commit", "-m", name);
}

describe("findWorktreeRemovalBlocker with real Git", () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "amble-blockers-"));
    const remote = join(root, "remote.git");
    repo = join(root, "repo");
    git(root, "init", "--bare", remote);
    git(root, "clone", remote, repo);
    commit("first");
    git(repo, "push", "origin", "HEAD");
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("passes a clean worktree whose commits are all on a remote", async () => {
    expect(await findWorktreeRemovalBlocker(repo)).toBeNull();
  });

  it("refuses commits on a branch that was never pushed", async () => {
    git(repo, "checkout", "-b", "local-only");
    commit("second");
    expect(await findWorktreeRemovalBlocker(repo)).toBe(
      "The worktree has commits that are not pushed.",
    );
  });

  it("refuses ignored local files", async () => {
    writeFileSync(join(repo, ".git", "info", "exclude"), ".env\n");
    writeFileSync(join(repo, ".env"), "local");
    expect(await findWorktreeRemovalBlocker(repo)).toBe("The worktree holds ignored local files.");
  });

  it("refuses when Git cannot answer", async () => {
    expect(await findWorktreeRemovalBlocker(join(root, "missing"))).toBe(
      "Git could not check the worktree.",
    );
  });
});
