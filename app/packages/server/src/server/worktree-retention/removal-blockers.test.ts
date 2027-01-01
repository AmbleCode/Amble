import { execFileSync } from "node:child_process";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { findWorktreeRemovalBlocker } from "./removal-blockers.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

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
    root = createTempDirSync("amble-blockers-");
    const remote = join(root, "remote.git");
    repo = join(root, "repo");
    git(root, "init", "--bare", remote);
    git(root, "clone", remote, repo);
    commit("first");
    git(repo, "push", "origin", "HEAD");
  });
  afterEach(() => {
    removeTempDirSync(root);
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

  function write(name: string): void {
    mkdirSync(dirname(join(repo, name)), { recursive: true });
    writeFileSync(join(repo, name), name);
  }

  function ignore(...patterns: string[]): void {
    writeFileSync(join(repo, ".git", "info", "exclude"), `${patterns.join("\n")}\n`);
  }

  // Git names `only/` and `deep/` rather than the dependency folders inside them.
  it("passes ignored dependency folders at any depth", async () => {
    mkdirSync(join(repo, "app"));
    commit("app/source");
    git(repo, "push", "origin", "HEAD");
    ignore("node_modules");
    write("node_modules/p/index.js");
    write("app/node_modules/p/index.js");
    write("app/only/node_modules/p/index.js");
    write("deep/a/b/node_modules/p/index.js");
    write("pkg é/node_modules/p/index.js");

    expect(await findWorktreeRemovalBlocker(repo)).toBeNull();
  });

  it.each([
    ["a file beside a nested dependency folder", "deep/a/.env"],
    ["a file named node_modules", "deep/b/node_modules"],
    ["a folder that only resembles one", "deep/node_modules-backup/index.js"],
  ])("refuses %s", async (_name, file) => {
    ignore("node_modules", "node_modules-backup", ".env");
    write("deep/a/node_modules/p/index.js");
    write(file);

    expect(await findWorktreeRemovalBlocker(repo)).toBe("The worktree holds ignored local files.");
  });

  it("refuses ignored files in a dependency folder that has tracked files", async () => {
    mkdirSync(join(repo, "node_modules"));
    commit("node_modules/tracked");
    git(repo, "push", "origin", "HEAD");
    ignore("node_modules");
    write("node_modules/local/notes.txt");

    expect(await findWorktreeRemovalBlocker(repo)).toBe("The worktree holds ignored local files.");
  });

  it("refuses an ignored link to a folder that holds only dependencies", async () => {
    ignore("elsewhere", "node_modules");
    mkdirSync(join(root, "outside", "node_modules", "p"), { recursive: true });
    writeFileSync(join(root, "outside", "node_modules", "p", "index.js"), "outside");
    symlinkSync(join(root, "outside"), join(repo, "elsewhere"), "junction");

    expect(await findWorktreeRemovalBlocker(repo)).toBe("The worktree holds ignored local files.");
  });

  it("refuses when Git cannot answer", async () => {
    expect(await findWorktreeRemovalBlocker(join(root, "missing"))).toBe(
      "Git could not check the worktree.",
    );
  });
});
