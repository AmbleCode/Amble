import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getCheckoutDiff, listCheckoutCommits } from "./checkout-git.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) removeTempDirSync(root);
});
function repository() {
  const cwd = createTempDirSync("amble-comparison-", { cleanup: "manual" });
  roots.push(cwd);
  const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  git("init", "-b", "main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.test");
  writeFileSync(join(cwd, "file.txt"), "root\n");
  git("add", "file.txt");
  git("commit", "-m", "root");
  git("branch", "other");
  writeFileSync(join(cwd, "file.txt"), "workspace\n");
  git("add", "file.txt");
  git("commit", "-m", "workspace");
  git("checkout", "other");
  writeFileSync(join(cwd, "base.txt"), "alternate\n");
  git("add", "base.txt");
  git("commit", "-m", "alternate");
  git("checkout", "main");
  return { cwd, git };
}
function identity(cwd: string, git: (...args: string[]) => string) {
  return {
    head: git("rev-parse", "HEAD"),
    branch: git("symbolic-ref", "HEAD"),
    index: readFileSync(join(cwd, ".git", "index")),
    config: readFileSync(join(cwd, ".git", "config")),
    status: git("status", "--porcelain=v1"),
    file: readFileSync(join(cwd, "file.txt")),
  };
}
describe("explicit read-only comparison branch", () => {
  it("uses its pinned commit merge base and leaves Git state and dirty work untouched", async () => {
    const { cwd, git } = repository();
    writeFileSync(join(cwd, "file.txt"), "unsaved working bytes\n");
    const before = identity(cwd, git);
    const result = await getCheckoutDiff(cwd, {
      mode: "base",
      comparisonBaseRef: "refs/heads/other",
    });
    expect(result.diff).toContain("+workspace");
    expect(result.diff).not.toContain("unsaved working bytes");
    const commits = await listCheckoutCommits({ cwd, comparisonBaseRef: "refs/heads/other" });
    expect(commits.baseRef).toBe("refs/heads/other");
    expect(commits.commits.some((entry) => entry.subject === "workspace")).toBe(true);
    expect(identity(cwd, git)).toEqual(before);
  });
  it("uses the pinned alternate commit when the histories have no merge base", async () => {
    const { cwd, git } = repository();
    git("checkout", "--orphan", "unrelated");
    git("rm", "-rf", ".");
    writeFileSync(join(cwd, "unrelated.txt"), "separate\n");
    git("add", ".");
    git("commit", "-m", "unrelated");
    git("checkout", "main");
    const before = identity(cwd, git);
    const result = await getCheckoutDiff(cwd, {
      mode: "base",
      comparisonBaseRef: "refs/heads/unrelated",
    });
    expect(result.diff).toContain("unrelated.txt");
    expect(result.diff).toContain("file.txt");
    expect(identity(cwd, git)).toEqual(before);
  });
  it("rejects a vanished or non-branch selection without relabelling default data", async () => {
    const { cwd, git } = repository();
    const before = identity(cwd, git);
    for (const comparisonBaseRef of ["refs/heads/gone", "refs/tags/gone", "main", "--help"])
      await expect(getCheckoutDiff(cwd, { mode: "base", comparisonBaseRef })).rejects.toMatchObject(
        { code: "NOT_ALLOWED" },
      );
    expect(identity(cwd, git)).toEqual(before);
  });
});
