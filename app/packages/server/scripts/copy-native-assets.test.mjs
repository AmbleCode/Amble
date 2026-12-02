import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { copyNativeAssets, NATIVE_XCTEST_FILES } from "./copy-native-assets.mjs";

const roots = [];
test.afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-native-assets-"));
  roots.push(root);
  const source = path.join(root, "source");
  const destination = path.join(
    root,
    "dist",
    "server",
    "features",
    "app-development",
    "native-app-preview",
    "native",
    "xctest-preview",
  );
  for (const relative of NATIVE_XCTEST_FILES) {
    const file = path.join(source, relative);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `source:${relative}\n`);
  }
  return { source, destination };
}

test("copies only the exact public helper source inventory and writes deterministic hashes", async () => {
  const f = await fixture();
  const manifest = await copyNativeAssets({ sourceRoot: f.source, destinationRoot: f.destination });
  assert.deepEqual(
    manifest.files.map((file) => file.path),
    [...NATIVE_XCTEST_FILES].sort(),
  );
  assert.equal(manifest.files[0].sha256.length, 64);
  const saved = JSON.parse(
    await readFile(path.join(f.destination, "xctest-preview.manifest.json"), "utf8"),
  );
  assert.deepEqual(saved, manifest);
});

test("rejects stale destination files without deleting unrelated content", async () => {
  const f = await fixture();
  const first = await copyNativeAssets({ sourceRoot: f.source, destinationRoot: f.destination });
  await writeFile(path.join(f.destination, "keep.txt"), "unrelated");
  await writeFile(path.join(f.source, "AmblePreviewTests.swift"), "updated\n");
  assert.equal(first.files[2].bytes > 0, true);
  await assert.rejects(
    copyNativeAssets({ sourceRoot: f.source, destinationRoot: f.destination }),
    /NATIVE_ASSET_DESTINATION_INVENTORY_MISMATCH/,
  );
  assert.equal(await readFile(path.join(f.destination, "keep.txt"), "utf8"), "unrelated");
});

test("rejects private headers, caches, and unexpected files before copying", async () => {
  const f = await fixture();
  await mkdir(path.join(f.source, "PrivateHeaders"), { recursive: true });
  await writeFile(path.join(f.source, "PrivateHeaders", "XCTest.h"), "private");
  await assert.rejects(
    copyNativeAssets({ sourceRoot: f.source, destinationRoot: f.destination }),
    /NATIVE_ASSET_INVENTORY_MISMATCH/,
  );
});

test("rejects symlinked helper files", async () => {
  const f = await fixture();
  const target = path.join(f.source, "AmblePreviewTests.swift");
  await rm(target);
  const outside = path.join(f.source, "outside.swift");
  await writeFile(outside, "outside");
  try {
    await symlink(outside, target);
  } catch (error) {
    if (error?.code === "EPERM" || error?.code === "EOPNOTSUPP") return;
    throw error;
  }
  await assert.rejects(
    copyNativeAssets({ sourceRoot: f.source, destinationRoot: f.destination }),
    /NATIVE_ASSET_SYMLINK|NATIVE_ASSET_INVALID/,
  );
});

test("refuses destinations outside the managed server asset subtree", async () => {
  const f = await fixture();
  await assert.rejects(
    copyNativeAssets({
      sourceRoot: f.source,
      destinationRoot: path.join(path.dirname(f.source), "dist"),
    }),
    /NATIVE_ASSET_DESTINATION_INVALID/,
  );
});

test("rejects a destination symlink before writing through it", async () => {
  const f = await fixture();
  const outside = path.join(path.dirname(f.destination), "outside");
  await mkdir(outside, { recursive: true });
  await rm(f.destination, { recursive: true, force: true });
  try {
    await symlink(outside, f.destination, "junction");
  } catch (error) {
    if (error?.code === "EPERM" || error?.code === "EOPNOTSUPP") return;
    throw error;
  }
  await assert.rejects(
    copyNativeAssets({ sourceRoot: f.source, destinationRoot: f.destination }),
    /NATIVE_ASSET_SYMLINK|NATIVE_ASSET_DESTINATION_INVALID/,
  );
});
