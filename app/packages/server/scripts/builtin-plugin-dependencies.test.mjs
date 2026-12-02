import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { stageBuiltinPluginDependencies } from "./builtin-plugin-dependencies.mjs";

function fixture(t, crossSpawn) {
  const root = mkdtempSync(path.join(tmpdir(), "amble-plugin-dependency-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const packageRoot = path.join(root, "node_modules/cross-spawn");
  mkdirSync(packageRoot, { recursive: true });
  writeFileSync(path.join(root, "package.json"), "{}");
  writeFileSync(path.join(packageRoot, "package.json"), JSON.stringify(crossSpawn));
  return {
    serverPackagePath: path.join(root, "package.json"),
    targetDirectory: path.join(root, "output"),
  };
}

test("rejects an installed version outside the locked dependency closure", (t) => {
  const args = fixture(t, { name: "cross-spawn", version: "7.0.5" });
  assert.throws(() => stageBuiltinPluginDependencies(args), /differs from qualified lock/);
});

test("rejects a new transitive dependency before copying", (t) => {
  const args = fixture(t, {
    name: "cross-spawn",
    version: "7.0.6",
    dependencies: { unreviewed: "1.0.0" },
  });
  assert.throws(
    () => stageBuiltinPluginDependencies(args),
    /Unreviewed built-in dependency: unreviewed/,
  );
});

test("rejects optional dependency changes", (t) => {
  const args = fixture(t, {
    name: "cross-spawn",
    version: "7.0.6",
    optionalDependencies: { optional: "1.0.0" },
  });
  assert.throws(() => stageBuiltinPluginDependencies(args), /Optional built-in dependencies/);
});

test("preserves an existing destination instead of overwriting it", (t) => {
  const args = fixture(t, { name: "cross-spawn", version: "7.0.6" });
  const modules = path.join(args.targetDirectory, "claude-code-mods/node_modules");
  mkdirSync(modules, { recursive: true });
  const existing = path.join(modules, "keep.txt");
  writeFileSync(existing, "existing input");
  assert.throws(() => stageBuiltinPluginDependencies(args), /must be fresh/);
  assert.equal(readFileSync(existing, "utf8"), "existing input");
});
