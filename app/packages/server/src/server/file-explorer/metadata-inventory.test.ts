import { afterEach, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { listExplorerMetadataEntriesSync } from "./service.js";

const roots: string[] = [];
function directory(): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "amble-metadata-inventory-"));
  roots.push(root);
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

it("returns bounded names and distinguishes a complete inventory", () => {
  const root = directory();
  writeFileSync(path.join(root, "package.json"), "{}");
  mkdirSync(path.join(root, "scripts"));
  expect(listExplorerMetadataEntriesSync({ root })).toEqual({
    files: ["package.json"],
    directories: ["scripts"],
    complete: true,
  });
  for (let index = 0; index < 512; index++) writeFileSync(path.join(root, `file-${index}`), "");
  const inventory = listExplorerMetadataEntriesSync({ root });
  expect(inventory.complete).toBe(false);
  expect(inventory.files.length + inventory.directories.length).toBe(512);
});

it("denies traversal and inventory through an external directory link", () => {
  const root = directory();
  const outside = directory();
  symlinkSync(
    outside,
    path.join(root, "linked"),
    process.platform === "win32" ? "junction" : "dir",
  );
  expect(() => listExplorerMetadataEntriesSync({ root, relativePath: ".." })).toThrow();
  expect(() => listExplorerMetadataEntriesSync({ root, relativePath: "linked" })).toThrow();
  expect(listExplorerMetadataEntriesSync({ root }).directories).not.toContain("linked");
});
