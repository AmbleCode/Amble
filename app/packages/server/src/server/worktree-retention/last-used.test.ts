import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getWorktreeLastUsedAt } from "./last-used.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

let base: string;

beforeEach(() => {
  base = createTempDirSync("amble-last-used-");
});

afterEach(() => {
  removeTempDirSync(base);
});

const seconds = (value: number) => new Date(value * 1000);

describe("getWorktreeLastUsedAt", () => {
  it("returns null for a missing path", async () => {
    expect(await getWorktreeLastUsedAt(path.join(base, "missing"))).toBeNull();
  });

  it("uses the directory time when there is no Git directory", async () => {
    utimesSync(base, seconds(1000), seconds(1000));
    expect(await getWorktreeLastUsedAt(base)).toBe(1_000_000);
  });

  it("prefers a newer HEAD log over an older directory time", async () => {
    const gitDir = path.join(base, "admin");
    mkdirSync(path.join(gitDir, "logs"), { recursive: true });
    writeFileSync(path.join(gitDir, "HEAD"), "ref: refs/heads/main\n");
    writeFileSync(path.join(gitDir, "logs", "HEAD"), "");
    utimesSync(path.join(gitDir, "logs", "HEAD"), seconds(5000), seconds(5000));
    utimesSync(path.join(gitDir, "HEAD"), seconds(100), seconds(100));
    const worktree = path.join(base, "wt");
    mkdirSync(worktree);
    writeFileSync(path.join(worktree, ".git"), `gitdir: ${gitDir}\n`);
    utimesSync(worktree, seconds(2000), seconds(2000));
    expect(await getWorktreeLastUsedAt(worktree)).toBe(5_000_000);
  });

  it("prefers a newer directory time over an older HEAD log", async () => {
    const worktree = path.join(base, "wt");
    const gitDir = path.join(worktree, ".git");
    mkdirSync(path.join(gitDir, "logs"), { recursive: true });
    writeFileSync(path.join(gitDir, "HEAD"), "ref: refs/heads/main\n");
    writeFileSync(path.join(gitDir, "logs", "HEAD"), "");
    utimesSync(path.join(gitDir, "HEAD"), seconds(10), seconds(10));
    utimesSync(path.join(gitDir, "logs", "HEAD"), seconds(10), seconds(10));
    utimesSync(worktree, seconds(9000), seconds(9000));
    expect(await getWorktreeLastUsedAt(worktree)).toBe(9_000_000);
  });
});
