import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";

import {
  getCommitCompareDiff,
  getCommitDiff,
} from "../features/workspaces/git-history/git-tree.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";
import { getCommitFileDiff } from "./checkout-git.js";

let directory: string;
let marker: string;

function git(...args: string[]) {
  return execFileSync(
    "git",
    ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args],
    { cwd: directory, encoding: "utf8" },
  ).trim();
}

beforeAll(() => {
  directory = createTempDirSync("amble-textconv-", { cleanup: "manual" });
  marker = path.join(directory, "ran");
  git("init", "-q");
  writeFileSync(path.join(directory, ".gitattributes"), "*.txt diff=hostile\n");
  writeFileSync(path.join(directory, "a.txt"), "one\n");
  git("add", ".");
  git("commit", "-q", "--no-gpg-sign", "-m", "first");
  writeFileSync(path.join(directory, "a.txt"), "two\n");
  git("commit", "-q", "--no-gpg-sign", "-am", "second");
  // Git runs both through its own shell, also on Windows.
  const program = `sh -c 'touch "${marker.replaceAll("\\", "/")}"; cat "$1"' -`;
  git("config", "diff.hostile.textconv", program);
  git("config", "diff.hostile.command", program);
});

afterAll(() => removeTempDirSync(directory));

test("reading a diff runs no program the repository configures", async () => {
  // The fixture is only meaningful if plain git does run it.
  git("diff", "--no-ext-diff", "HEAD~1", "HEAD");
  expect(existsSync(marker)).toBe(true);
  execFileSync("git", ["clean", "-qfx"], { cwd: directory });

  const head = git("rev-parse", "HEAD");
  const file = await getCommitFileDiff({ cwd: directory, sha: head, path: "a.txt" });
  const history = await getCommitDiff({ directory, hash: head, path: "a.txt" });
  const compare = await getCommitCompareDiff({
    directory,
    base: "HEAD~1",
    head: "HEAD",
    path: "a.txt",
  });

  expect(file).not.toBeNull();
  expect(history.patch).toContain("+two");
  expect(compare.patch).toContain("+two");
  expect(existsSync(marker)).toBe(false);
});
