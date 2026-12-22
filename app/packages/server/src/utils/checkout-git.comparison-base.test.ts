import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { listCheckoutCommits, resolveCheckoutDiffBase } from "./checkout-git.js";
import { ReviewComparisonBaseError } from "../features/review/review-base/index.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

let cwd: string;
const run = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

beforeEach(async () => {
  cwd = await createTempDir("comparison-base-", { cleanup: "manual" });
  run("init", "-b", "main");
  run("config", "user.email", "test@example.com");
  run("config", "user.name", "Test");
  await writeFile(join(cwd, "a.txt"), "base\n");
  run("add", ".");
  run("-c", "commit.gpgsign=false", "commit", "-m", "base");
  run("checkout", "-b", "release");
  await writeFile(join(cwd, "r.txt"), "release\n");
  run("add", ".");
  run("-c", "commit.gpgsign=false", "commit", "-m", "release");
  run("checkout", "-b", "feature");
  await writeFile(join(cwd, "f.txt"), "feature\n");
  run("add", ".");
  run("-c", "commit.gpgsign=false", "commit", "-m", "feature");
});
afterEach(async () => {
  await removeTempDir(cwd);
});

test("an explicit comparison branch becomes the diff base and the commit list base", async () => {
  const oid = run("rev-parse", "refs/heads/release");
  await expect(
    resolveCheckoutDiffBase(cwd, { mode: "base", comparisonBaseRef: "refs/heads/release" }),
  ).resolves.toBe(oid);
  const commits = await listCheckoutCommits({ cwd, comparisonBaseRef: "refs/heads/release" });
  expect(commits.baseRef).toBe("refs/heads/release");
  expect(commits.commits.filter((commit) => !commit.isOnBase).map((c) => c.subject)).toEqual([
    "feature",
  ]);
});

test("a comparison override must be a full local or remote branch ref", async () => {
  await expect(
    resolveCheckoutDiffBase(cwd, { mode: "base", comparisonBaseRef: "refs/tags/v1" }),
  ).rejects.toBeInstanceOf(ReviewComparisonBaseError);
  await expect(
    resolveCheckoutDiffBase(cwd, { mode: "base", comparisonBaseRef: "refs/heads/missing" }),
  ).rejects.toBeInstanceOf(ReviewComparisonBaseError);
});
