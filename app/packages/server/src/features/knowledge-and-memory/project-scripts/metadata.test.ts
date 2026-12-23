import { afterEach, expect, it, vi } from "vitest";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as explorer from "../../../server/file-explorer/service.js";
import { projectScriptMetadata } from "./metadata.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
function project(): string {
  const root = createTempDirSync("amble-script-metadata-", { cleanup: "manual" });
  roots.push(root);
  return root;
}
afterEach(() => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) removeTempDirSync(root);
});

it("skips absent metadata without resolving every missing file", () => {
  const root = project();
  writeFileSync(path.join(root, "package.json"), "{}");
  const read = vi.spyOn(explorer, "readBoundedExplorerFileSync");
  const exists = vi.spyOn(explorer, "isExplorerMetadataFileSync");
  const reader = projectScriptMetadata(root);
  for (let index = 0; index < 80; index++) {
    expect(reader.read(`optional-${index}.json`)).toBeNull();
    expect(reader.exists(`optional-${index}.lock`)).toBe(false);
  }
  expect(reader.read("package.json")).toBe("{}");
  expect(read).toHaveBeenCalledTimes(1);
  expect(exists).not.toHaveBeenCalled();
});

it("skips probes below directories a complete parent inventory proves absent", () => {
  const root = project();
  const read = vi.spyOn(explorer, "readBoundedExplorerFileSync");
  const exists = vi.spyOn(explorer, "isExplorerMetadataFileSync");
  const inventory = vi.spyOn(explorer, "listExplorerMetadataEntriesSync");
  const reader = projectScriptMetadata(root);
  for (let index = 0; index < 24; index++) {
    expect(reader.read(`bin/nested/optional-${index}.sh`)).toBeNull();
    expect(reader.exists(`bin/optional-${index}.lock`)).toBe(false);
  }
  expect(read).not.toHaveBeenCalled();
  expect(exists).not.toHaveBeenCalled();
  expect(inventory).toHaveBeenCalledTimes(1);
  mkdirSync(path.join(root, "bin"));
  writeFileSync(path.join(root, "bin", "dev.sh"), "echo fresh");
  expect(projectScriptMetadata(root).read("bin/dev.sh")).toBe("echo fresh");
});

it("keeps protected reads through an existing internal directory link", () => {
  const root = project();
  mkdirSync(path.join(root, "actual"));
  writeFileSync(path.join(root, "actual", "dev.sh"), "echo linked");
  symlinkSync(
    path.join(root, "actual"),
    path.join(root, "bin"),
    process.platform === "win32" ? "junction" : "dir",
  );
  expect(projectScriptMetadata(root).read("bin/dev.sh")).toBe("echo linked");
  expect(projectScriptMetadata(root).directories("./")).toContain("actual");
});

it("a new discovery sees files created after a prior missing lookup", () => {
  const root = project();
  const before = projectScriptMetadata(root);
  expect(before.read("dev.sh")).toBeNull();
  writeFileSync(path.join(root, "dev.sh"), "echo fresh");
  expect(projectScriptMetadata(root).read("dev.sh")).toBe("echo fresh");
});

it("incomplete inventories fall back to authorized reads for unlisted files", () => {
  const root = project();
  writeFileSync(path.join(root, "package.json"), "{}");
  vi.spyOn(explorer, "listExplorerMetadataEntriesSync").mockReturnValue({
    files: [],
    directories: [],
    complete: false,
  });
  const reader = projectScriptMetadata(root);
  expect(reader.read("package.json")).toBe("{}");
  expect(reader.exists("package.json")).toBe(true);
});

it("unavailable inventories retain protected reads of accessible files", () => {
  const root = project();
  writeFileSync(path.join(root, "package.json"), "{}");
  vi.spyOn(explorer, "listExplorerMetadataEntriesSync").mockImplementation(() => {
    throw new Error("Directory listing unavailable");
  });
  const reader = projectScriptMetadata(root);
  expect(reader.read("package.json")).toBe("{}");
  expect(reader.exists("package.json")).toBe(true);
});

it("retains traversal and external directory-link denial", () => {
  const root = project();
  const outside = project();
  writeFileSync(path.join(outside, "dev.sh"), "outside");
  symlinkSync(
    outside,
    path.join(root, "linked"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const reader = projectScriptMetadata(root);
  expect(reader.read("../../dev.sh")).toBeNull();
  expect(reader.read("linked/dev.sh")).toBeNull();
  expect(reader.exists("linked/dev.sh")).toBe(false);
  expect(reader.directories(".")).not.toContain("linked");
});

it.runIf(process.platform === "win32")("retains Windows case and separator equivalence", () => {
  const root = project();
  mkdirSync(path.join(root, "Scripts"));
  writeFileSync(path.join(root, "Scripts", "DEV.PS1"), "Write-Output ready");
  expect(projectScriptMetadata(root).read("scripts\\dev.ps1")).toBe("Write-Output ready");
});
