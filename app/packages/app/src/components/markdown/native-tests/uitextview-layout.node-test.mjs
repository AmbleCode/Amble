import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

// Compile the installed patched shadow-node implementation. React Native's
// size cache is modeled below; UIKit/device acceptance is a separate check.
const nativeDirectory =
  process.env.AMBLE_UITEXTVIEW_TEST_SOURCE ??
  fileURLToPath(
    new URL("../../../../../../node_modules/react-native-uitextview/ios/", import.meta.url),
  );
const directory = mkdtempSync(path.join(tmpdir(), "amble-uitextview-layout-"));
const executable = path.join(directory, process.platform === "win32" ? "layout.exe" : "layout");
const stripIncludes = (source) => source.replace(/^#include .*$/gm, "");

before(() => {
  const header = stripIncludes(
    readFileSync(path.join(nativeDirectory, "RNUITextViewShadowNode.h"), "utf8"),
  );
  const source = stripIncludes(
    readFileSync(path.join(nativeDirectory, "RNUITextViewShadowNode.cpp"), "utf8"),
  );
  const fixture = readFileSync(new URL("uitextview-layout.cpp", import.meta.url), "utf8")
    .replace("// INSERT_NATIVE_HEADER", header)
    .replace("// INSERT_NATIVE_SOURCE", source);
  const file = path.join(directory, "layout.cpp");
  writeFileSync(file, fixture);
  const compiler = process.env.CXX ?? (process.platform === "win32" ? "cl" : "c++");
  const args = /^cl(?:\.exe)?$/i.test(path.basename(compiler))
    ? [
        "/nologo",
        "/EHsc",
        "/std:c++17",
        file,
        `/Fe${executable}`,
        `/Fo${path.join(directory, "layout.obj")}`,
      ]
    : ["-std=c++17", file, "-o", executable];
  const result = spawnSync(compiler, args, {
    encoding: "utf8",
    windowsHide: true,
    timeout: 60_000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

after(() => {
  assert.equal(path.dirname(directory), path.resolve(tmpdir()));
  assert.ok(path.basename(directory).startsWith("amble-uitextview-layout-"));
  rmSync(directory, { recursive: true, force: true });
});

for (const [scenario, description] of [
  ["initial", "lays out complete history without a prior measurement"],
  ["clone", "retains all text when Fabric clones a measured paragraph"],
  ["growth", "publishes streamed growth when Yoga reuses the previous size"],
  ["isolation", "keeps separately measured paragraphs isolated"],
  ["styles", "retains formatted spans, link labels, line breaks and font scaling"],
  ["clear", "clears removed text even when the size cache is reused"],
]) {
  test(description, () => {
    const result = spawnSync(executable, [scenario], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 10_000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
}
