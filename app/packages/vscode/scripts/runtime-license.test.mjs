import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { readRuntimeLicense } from "./runtime-license.mjs";
const hash = (value) => createHash("sha256").update(value).digest("hex");

test("complete installed LICENSE.markdown text is retained without inferred recovery", () => {
  const root = mkdtempSync(join(tmpdir(), "amble-markdown-notice-"));
  try {
    const text = "Installed upstream license text\nCopyright fixture\n";
    writeFileSync(join(root, "LICENSE.markdown"), text);
    assert.equal(
      readRuntimeLicense(root, { name: "fixture", version: "1.0.0", license: "MIT" }),
      text,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("version-pinned recovery refuses unknown identities, changed manifests, text and duplicate pins", () => {
  const root = mkdtempSync(join(tmpdir(), "amble-notice-"));
  try {
    const dependency = join(root, "package");
    mkdirSync(dependency);
    const pinsDirectory = join(root, "pins");
    mkdirSync(pinsDirectory);
    const pkg = { name: "fixture", version: "1.0.0", license: "MIT" };
    const text = "Complete upstream license fixture";
    const pin = {
      ...pkg,
      source: "https://upstream.example/pinned/LICENSE",
      installedManifestSha256: hash(JSON.stringify(pkg)),
      sha256: hash(text),
      file: hash(text) + ".txt",
    };
    const writePins = (packages) =>
      writeFileSync(join(pinsDirectory, "index.json"), JSON.stringify({ version: 1, packages }));
    writePins([pin]);
    writeFileSync(join(pinsDirectory, pin.file), text);
    assert.match(readRuntimeLicense(dependency, pkg, pinsDirectory), /Complete upstream license/);
    assert.throws(
      () => readRuntimeLicense(dependency, { ...pkg, version: "1.0.1" }, pinsDirectory),
      /LICENSE_MISSING/,
    );
    assert.throws(
      () => readRuntimeLicense(dependency, { ...pkg, author: "changed" }, pinsDirectory),
      /IDENTITY_CHANGED/,
    );
    writeFileSync(join(pinsDirectory, pin.file), "changed");
    assert.throws(() => readRuntimeLicense(dependency, pkg, pinsDirectory), /TEXT_CHANGED/);
    writePins([pin, pin]);
    assert.throws(() => readRuntimeLicense(dependency, pkg, pinsDirectory), /LICENSE_MISSING/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
