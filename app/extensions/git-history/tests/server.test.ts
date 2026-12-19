import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  getCommitCompare,
  getCommitCompareDiff,
  getCommitDetail,
  getCommitDiff,
  getGitTree,
} from "../server/git-tree";
import { inWorkspace } from "../server/workspace";

let root: string;
let directory: string;

function git(...args: string[]) {
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args], {
    cwd: directory,
    stdio: "ignore",
  });
}

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "amble-git-history-"));
  directory = root;
  git("init", "-q");
  writeFileSync(path.join(directory, "a.txt"), "one\n");
  git("add", "a.txt");
  git("commit", "-q", "--no-gpg-sign", "-m", "first commit");
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("git history server", () => {
  it("reads the history of a real repository", async () => {
    const result = await getGitTree({ directory });
    expect(result.error).toBeFalsy();
    expect(JSON.stringify(result)).toContain("first commit");
  });

  it.each(["--output=owned.txt", "-p"])("refuses %s as a revision", async (revision) => {
    const calls = [
      () => getCommitDetail({ directory, hash: revision }),
      () => getCommitDiff({ directory, hash: revision, path: "a.txt" }),
      () => getCommitCompare({ directory, base: revision, head: "HEAD" }),
      () => getCommitCompareDiff({ directory, base: "HEAD", head: revision, path: "a.txt" }),
    ];
    for (const call of calls) {
      const result = await call().catch((error: Error) => ({ error: error.message }));
      expect(result.error).toMatch(/Invalid revision/);
    }
  });

  it("refuses a file outside the workspace", async () => {
    const result = await getCommitDiff({
      directory,
      hash: "UNCOMMITTED",
      path: "../outside.txt",
    }).catch((error: Error) => ({ error: error.message }));
    expect(result.error).toMatch(/outside the workspace/);
  });
});

describe("inWorkspace", () => {
  const context = {
    paseo: {
      workspaces: { list: async () => ({ entries: [{ workspaceDirectory: "/work/app" }] }) },
    },
  };
  const handler = inWorkspace(async (input: { directory: string }) => input.directory);

  it("runs for an open workspace", async () => {
    await expect(handler({ directory: "/work/app" }, context)).resolves.toBe("/work/app");
  });

  it("refuses any other folder", async () => {
    await expect(handler({ directory: "/etc" }, context)).rejects.toThrow(/not an open workspace/);
  });
});
