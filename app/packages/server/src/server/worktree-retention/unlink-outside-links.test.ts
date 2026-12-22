import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { unlinkLinksPointingOutsideWorktree } from "./unlink-outside-links.js";

let base: string;
let worktree: string;
let outside: string;

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), "amble-unlink-links-"));
  worktree = path.join(base, "worktree");
  outside = path.join(base, "outside");
  mkdirSync(worktree, { recursive: true });
  mkdirSync(outside, { recursive: true });
  writeFileSync(path.join(outside, "precious.txt"), "keep me");
});

afterEach(() => {
  // Never follow a link while cleaning up after the test either.
  for (const name of ["link", "nested/link", "inner-link"]) {
    try {
      rmSync(path.join(worktree, name), { force: true });
    } catch {
      // Already gone.
    }
  }
  rmSync(base, { recursive: true, force: true });
});

function expectOutsideUntouched() {
  expect(readFileSync(path.join(outside, "precious.txt"), "utf8")).toBe("keep me");
}

describe.skipIf(process.platform === "win32")("symbolic links (POSIX)", () => {
  it("unlinks a directory symlink that points outside and leaves the target intact", async () => {
    symlinkSync(outside, path.join(worktree, "link"), "dir");
    const removed = await unlinkLinksPointingOutsideWorktree(worktree);
    expect(removed.map((entry) => entry.path)).toEqual([path.join(worktree, "link")]);
    expect(existsSync(path.join(worktree, "link"))).toBe(false);
    expectOutsideUntouched();
  });

  it("unlinks a link found inside a nested directory", async () => {
    mkdirSync(path.join(worktree, "nested"));
    symlinkSync(outside, path.join(worktree, "nested", "link"), "dir");
    await unlinkLinksPointingOutsideWorktree(worktree);
    expect(existsSync(path.join(worktree, "nested", "link"))).toBe(false);
    expectOutsideUntouched();
  });

  it("unlinks a file symlink and a dangling symlink that lead outside", async () => {
    symlinkSync(path.join(outside, "precious.txt"), path.join(worktree, "file-link"));
    symlinkSync(path.join(base, "missing"), path.join(worktree, "dangling"));
    const removed = await unlinkLinksPointingOutsideWorktree(worktree);
    expect(removed).toHaveLength(2);
    expectOutsideUntouched();
  });

  it("leaves a symlink that stays inside the worktree", async () => {
    mkdirSync(path.join(worktree, "real"));
    symlinkSync(path.join(worktree, "real"), path.join(worktree, "inner-link"), "dir");
    const removed = await unlinkLinksPointingOutsideWorktree(worktree);
    expect(removed).toEqual([]);
    expect(lstatSync(path.join(worktree, "inner-link")).isSymbolicLink()).toBe(true);
  });

  it("does not walk through a link into the directory it points at", async () => {
    // A link inside the outside directory must not be reached through the worktree's link.
    mkdirSync(path.join(outside, "deep"));
    symlinkSync(base, path.join(outside, "deep", "back"), "dir");
    symlinkSync(outside, path.join(worktree, "link"), "dir");
    await unlinkLinksPointingOutsideWorktree(worktree);
    expect(lstatSync(path.join(outside, "deep", "back")).isSymbolicLink()).toBe(true);
    expectOutsideUntouched();
  });
});

describe.skipIf(process.platform !== "win32")("junctions (Windows)", () => {
  it("unlinks a junction that points outside and leaves the target intact", async () => {
    symlinkSync(outside, path.join(worktree, "link"), "junction");
    const removed = await unlinkLinksPointingOutsideWorktree(worktree);
    expect(removed.map((entry) => entry.path)).toEqual([path.join(worktree, "link")]);
    expect(existsSync(path.join(worktree, "link"))).toBe(false);
    expectOutsideUntouched();
  });

  it("leaves a junction that stays inside the worktree", async () => {
    mkdirSync(path.join(worktree, "real"));
    symlinkSync(path.join(worktree, "real"), path.join(worktree, "inner-link"), "junction");
    expect(await unlinkLinksPointingOutsideWorktree(worktree)).toEqual([]);
    expect(existsSync(path.join(worktree, "inner-link"))).toBe(true);
  });
});

describe("plain directories", () => {
  it("returns nothing for a worktree without links", async () => {
    mkdirSync(path.join(worktree, "src"));
    writeFileSync(path.join(worktree, "src", "a.ts"), "x");
    expect(await unlinkLinksPointingOutsideWorktree(worktree)).toEqual([]);
    expect(existsSync(path.join(worktree, "src", "a.ts"))).toBe(true);
  });
});
