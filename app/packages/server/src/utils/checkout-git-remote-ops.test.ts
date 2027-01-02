import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";
import { pullCurrentBranch, pushCurrentBranch } from "./checkout-git.js";

let root: string;
let remote: string;
let mine: string;
let theirs: string;

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function configure(cwd: string): void {
  git(cwd, "config", "user.email", "test@example.com");
  git(cwd, "config", "user.name", "Test");
  git(cwd, "config", "commit.gpgsign", "false");
}

function commit(cwd: string, name: string): void {
  writeFileSync(join(cwd, name), name);
  git(cwd, "add", name);
  git(cwd, "commit", "-m", name);
}

const remoteSubjects = () => git(remote, "log", "--format=%s", "main").split("\n");

beforeEach(async () => {
  root = await createTempDir("checkout-remote-ops-");
  remote = join(root, "remote.git");
  mine = join(root, "mine");
  theirs = join(root, "theirs");
  git(root, "init", "--bare", "-b", "main", remote);
  git(root, "clone", remote, mine);
  configure(mine);
  git(mine, "checkout", "-B", "main");
  commit(mine, "base");
  git(mine, "push", "-u", "origin", "main");
  git(root, "clone", remote, theirs);
  configure(theirs);
});

afterEach(async () => {
  await removeTempDir(root);
});

test("force push replaces a commit this branch has held", async () => {
  commit(mine, "first");
  await pushCurrentBranch(mine);
  git(mine, "commit", "--amend", "-m", "rewritten");

  await pushCurrentBranch(mine, undefined, undefined, { forceWithLease: true });

  expect(remoteSubjects()).toEqual(["rewritten", "base"]);
});

test("force push keeps a commit that was only fetched", async () => {
  commit(theirs, "theirs");
  git(theirs, "push");
  commit(mine, "mine");
  git(mine, "fetch");

  await expect(
    pushCurrentBranch(mine, undefined, undefined, { forceWithLease: true }),
  ).rejects.toThrow("Push rejected");

  expect(remoteSubjects()).toEqual(["theirs", "base"]);
});

test("pull with rebase puts local commits on top of the remote ones", async () => {
  commit(theirs, "theirs");
  git(theirs, "push");
  commit(mine, "mine");

  await pullCurrentBranch(mine, undefined, undefined, { rebase: true });

  expect(git(mine, "log", "--format=%s").split("\n")).toEqual(["mine", "theirs", "base"]);
});
