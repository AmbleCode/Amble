import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  getCommitCompare,
  getCommitCompareDiff,
  getCommitDetail,
  getCommitDiff,
  getGitTree,
} from "./git-tree.js";
import { runGitHistory } from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let root: string;
let directory: string;

function git(...args: string[]) {
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args], {
    cwd: directory,
    stdio: "ignore",
  });
}

beforeAll(() => {
  root = createTempDirSync("amble-git-history-", { cleanup: "manual" });
  directory = root;
  git("init", "-q");
  writeFileSync(path.join(directory, "a.txt"), "one\n");
  git("add", "a.txt");
  git("commit", "-q", "--no-gpg-sign", "-m", "first commit");
});

afterAll(() => removeTempDirSync(root));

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

describe("runGitHistory", () => {
  const workspaces = async () => [directory];
  const request = { kind: "read" as const, op: "tree", input: {} };

  it("runs for an open workspace", async () => {
    const result = await runGitHistory({ ...request, cwd: directory }, workspaces);
    expect(JSON.stringify(result)).toContain("first commit");
  });

  it("refuses any other folder, also one named in the input", async () => {
    await expect(
      runGitHistory({ ...request, cwd: path.dirname(directory) }, workspaces),
    ).rejects.toThrow(/not an open workspace/);
    const result = await runGitHistory(
      { ...request, cwd: directory, input: { directory: tmpdir() } },
      workspaces,
    );
    expect(JSON.stringify(result)).toContain("first commit");
  });

  it("keeps changes and fetches out of the read request", async () => {
    await expect(
      runGitHistory({ ...request, cwd: directory, op: "branch" }, workspaces),
    ).rejects.toThrow(/Unknown/);
    await expect(
      runGitHistory({ ...request, cwd: directory, input: { sync: true } }, workspaces),
    ).rejects.toThrow(/Fetch/);
  });
});
