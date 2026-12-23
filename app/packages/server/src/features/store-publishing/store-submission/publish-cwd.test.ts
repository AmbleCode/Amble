import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { allowsPublishCwd, isWithinAnyRoot } from "./publish-cwd.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

test("accepts the registered root itself and a path inside it", () => {
  expect(isWithinAnyRoot(["/projects/app"], "/projects/app")).toBe(true);
  expect(isWithinAnyRoot(["/projects/app"], "/projects/app/sub/dir")).toBe(true);
});

test("rejects a parent, a sibling and a prefix lookalike", () => {
  expect(isWithinAnyRoot(["/projects/app"], "/projects")).toBe(false);
  expect(isWithinAnyRoot(["/projects/app"], "/other/app")).toBe(false);
  expect(isWithinAnyRoot(["/projects/app"], "/projects/app-evil")).toBe(false);
});

test("ignores empty roots", () => {
  expect(isWithinAnyRoot(["", null, undefined], "/projects/app")).toBe(false);
  expect(isWithinAnyRoot(["", "/projects/app"], "/projects/app")).toBe(true);
});

test("allows an absent cwd but refuses a blank or undeclared one", () => {
  const roots = ["/projects/app"];
  expect(allowsPublishCwd(null, roots)).toBe(true);
  expect(allowsPublishCwd("", roots)).toBe(false);
  expect(allowsPublishCwd("   ", roots)).toBe(false);
  expect(allowsPublishCwd("/elsewhere", roots)).toBe(false);
  expect(allowsPublishCwd("/projects/app", roots)).toBe(true);
});

test("refuses a symlink inside a root that points outside it", () => {
  const base = createTempDirSync("amble-publish-cwd-", { cleanup: "manual" });
  try {
    const root = join(base, "project");
    const outside = join(base, "outside");
    const link = join(root, "escape");
    mkdirSync(root);
    mkdirSync(outside);
    mkdirSync(join(outside, "child"));
    try {
      symlinkSync(outside, link, "junction");
    } catch {
      return; // Symlink creation is unavailable on this host (Windows without privilege).
    }
    // The symlink's real path is outside the root, so it is refused even though the
    // literal path sits inside it.
    expect(isWithinAnyRoot([root], link)).toBe(false);
    expect(isWithinAnyRoot([root], join(link, "child"))).toBe(false);
    // A real child inside the root is accepted.
    expect(isWithinAnyRoot([root], join(root, "child"))).toBe(true);
  } finally {
    removeTempDirSync(base);
  }
});
