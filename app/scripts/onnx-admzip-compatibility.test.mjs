// Pure compatibility checks for ONNX1.31.1's actual adm-zip consumer.
// Fixtures contain marker bytes; no ONNX import, download or native execution.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
const foundation = fileURLToPath(new URL("../", import.meta.url));
const consumer = path.join(foundation, "node_modules/onnxruntime-node/script/install-utils.js");
const request = createRequire(consumer),
  resolved = request.resolve("adm-zip");
assert.ok(resolved.startsWith(path.join(foundation, "node_modules") + path.sep));
const AdmZip = request("adm-zip");
const fixture = fileURLToPath(new URL("./fixtures/onnx-zip/nuget-layout.zip", import.meta.url));
const manifest = JSON.parse(
  readFileSync(new URL("./fixtures/onnx-zip/manifest.json", import.meta.url), "utf8"),
);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
test("ONNX1.31.1 resolves exact admitted adm-zip0.6.1 and reads fixed NuGet fixture", () => {
  const onnx = JSON.parse(
    readFileSync(path.join(path.dirname(consumer), "../package.json"), "utf8"),
  );
  const zip = JSON.parse(readFileSync(request.resolve("adm-zip/package.json"), "utf8"));
  assert.equal(onnx.version, "1.31.1");
  assert.equal(zip.version, "0.6.1");
  const archive = new AdmZip(fixture);
  for (const expected of manifest.entries) {
    const entry = archive.getEntry(expected.path);
    assert.ok(entry);
    assert.equal(sha(entry.getData()), expected.sha256);
  }
  assert.equal(archive.getEntry("missing-native-file.dll"), null);
});
test("ONNX selected-entry extraction preserves basenames, overwrite and exact bytes", () => {
  const owned = mkdtempSync(path.join(tmpdir(), "amble-onnx-zip-compat-"));
  try {
    const extractDir = path.join(owned, "extracted");
    mkdirSync(extractDir);
    const archive = new AdmZip(fixture);
    for (const expected of manifest.entries) {
      const entry = archive.getEntry(expected.path);
      const target = path.join(extractDir, expected.basename);
      writeFileSync(target, "old destination bytes");
      assert.equal(archive.extractEntryTo(entry, extractDir, false, true), true);
      const actual = readFileSync(target);
      assert.equal(actual.length, expected.bytes);
      assert.equal(sha(actual), expected.sha256);
    }
  } finally {
    rmSync(owned, { recursive: true, force: true });
  }
});
test("candidate rejects duplicate-name and truncated archives rather than ambiguous extraction", () => {
  const duplicate = fileURLToPath(
    new URL("./fixtures/onnx-zip/duplicate-name.zip", import.meta.url),
  );
  assert.throws(() => new AdmZip(duplicate).getEntries());
  const truncated = readFileSync(fixture).subarray(0, 20);
  assert.throws(() => new AdmZip(truncated));
});
