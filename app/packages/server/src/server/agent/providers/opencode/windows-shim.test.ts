import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";

import { resolveOpenCodeShimTarget } from "./windows-shim.js";

let npm: string;

beforeEach(async () => {
  npm = await mkdtemp(path.join(tmpdir(), "amble-opencode-shim-"));
});

afterEach(async () => {
  await rm(npm, { recursive: true, force: true });
});

async function writeShim(line: string): Promise<string> {
  const shim = path.join(npm, "opencode.cmd");
  await writeFile(shim, `@ECHO off\r\nSETLOCAL\r\nCALL :find_dp0\r\n${line}\r\n`);
  return shim;
}

test("finds the executable an npm shim runs", async () => {
  const bin = path.join(npm, "node_modules", "@opencode", "cli", "bin");
  await mkdir(bin, { recursive: true });
  await writeFile(path.join(bin, "opencode.exe"), "");
  const shim = await writeShim('"%dp0%\\node_modules\\@opencode\\cli\\bin\\opencode.exe"   %*');

  expect(await resolveOpenCodeShimTarget(shim)).toBe(path.join(bin, "opencode.exe"));
});

test("keeps a shim that runs something else", async () => {
  await writeFile(path.join(npm, "node.exe"), "");
  const shim = await writeShim('"%dp0%\\node.exe" "%dp0%\\bin\\opencode.js" %*');

  expect(await resolveOpenCodeShimTarget(shim)).toBeNull();
});

test("keeps a shim whose target is missing, and anything that is not a shim", async () => {
  const shim = await writeShim('"%dp0%\\node_modules\\opencode-ai\\bin\\opencode.exe" %*');

  expect(await resolveOpenCodeShimTarget(shim)).toBeNull();
  expect(await resolveOpenCodeShimTarget(path.join(npm, "opencode.exe"))).toBeNull();
});
