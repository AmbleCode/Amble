"use strict";
// Local producer control, outside frozen application source. Full-file hashes stay mandatory.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const TEAM = process.env.APPLE_TEAM_ID ?? "TEAMID0000";
const PREFIX = "Contents/Resources/app.asar.unpacked/";
const RUNTIME =
  PREFIX +
  "node_modules/@getpaseo/server/dist/server/server/speech/providers/local/sherpa/native-runtime";
const DUPLICATE_RUNTIME =
  PREFIX +
  "node_modules/@getpaseo/server/dist/src/server/speech/providers/local/sherpa/native-runtime";
const DUPLICATE_SHERPA_NAMES = [
  "libsherpa-onnx-c-api.dylib",
  "libsherpa-onnx-cxx-api.dylib",
  "sherpa-onnx.node",
];
const ONNX = PREFIX + "node_modules/onnxruntime-node/bin/napi-v6/darwin/arm64";
const SHERPA_NAMES = [
  "libsherpa-onnx-c-api.dylib",
  "libsherpa-onnx-cxx-api.dylib",
  "sherpa-onnx.node",
  "libonnxruntime.1.23.2.dylib",
];
const ONNX_NAMES = ["libonnxruntime.1.23.2.dylib", "onnxruntime_binding.node"];
const UNIQUE_NAMES = [...new Set([...SHERPA_NAMES, ...ONNX_NAMES])].sort();
const sha = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");

function unlinked(file) {
  const absolute = path.resolve(file);
  let current = path.parse(absolute).root;
  for (const part of absolute.slice(current.length).split(path.sep)) {
    if (!part) continue;
    current = path.join(current, part);
    assert(!fs.lstatSync(current).isSymbolicLink(), "Linked native input denied");
  }
  return absolute;
}

function loadReceipt(file, expectedHash) {
  unlinked(file);
  assert(fs.lstatSync(file).isFile());
  assert.match(expectedHash, /^[a-f0-9]{64}$/);
  const bytes = fs.readFileSync(file);
  assert.equal(sha(bytes), expectedHash, "Signing receipt changed");
  const receipt = JSON.parse(bytes);
  validateReceipt(receipt);
  return receipt;
}

function validateReceipt(receipt) {
  assert.equal(receipt.schemaVersion, 1);
  assert.equal(receipt.target, "darwin-arm64");
  assert.equal(receipt.teamId, TEAM);
  for (const key of [
    "success",
    "originalSearchListRestored",
    "temporaryKeychainRemoved",
    "donorsPreserved",
  ])
    assert.equal(receipt[key], true, "Incomplete signing receipt: " + key);
  assert.equal(receipt.files.length, 5);
  assert.deepEqual(receipt.files.map((row) => row.name).sort(), UNIQUE_NAMES);
  for (const row of receipt.files) {
    assert.match(row.sha256, /^[a-f0-9]{64}$/);
    assert(Number.isSafeInteger(row.bytes) && row.bytes > 0);
    assert.equal(row.signatureVerified, true);
    assert.equal(row.equivalence.equal, true);
    assert.equal(
      row.identifier,
      "net.lyrestudio.lyre.desktop.native-speech." + row.name.replaceAll("_", "-"),
    );
  }
}

function retainedRows(receipt) {
  validateReceipt(receipt);
  const files = new Map(receipt.files.map((row) => [row.name, row]));
  return [
    ...SHERPA_NAMES.map((name) =>
      Object.assign({}, files.get(name), { relative: RUNTIME + "/assets/darwin-arm64/" + name }),
    ),
    // Only these three additional qualified copies retain their existing signatures.
    ...DUPLICATE_SHERPA_NAMES.map((name) =>
      Object.assign({}, files.get(name), {
        relative: DUPLICATE_RUNTIME + "/assets/darwin-arm64/" + name,
      }),
    ),
    ...ONNX_NAMES.map((name) =>
      Object.assign({}, files.get(name), { relative: ONNX + "/" + name }),
    ),
  ];
}

function exactSigningPatterns(app, receipt) {
  assert(path.isAbsolute(app) && path.resolve(app) === app);
  assert.equal(path.basename(app), "Lyre Foundation.app");
  const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return retainedRows(receipt).map((row) => "^" + escape(path.join(app, row.relative)) + "$");
}

function checkSignature(file, row) {
  assert.equal(process.platform, "darwin");
  const options = { encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "pipe"] };
  execFileSync("/usr/bin/codesign", ["--verify", "--strict", "--all-architectures", file], options);
  // codesign display writes to stderr; capture without exposing any key material.
  const { spawnSync } = require("node:child_process");
  const result = spawnSync("/usr/bin/codesign", ["--display", "--verbose=4", file], options);
  assert.equal(result.status, 0, "Signature inspection failed");
  const info = result.stdout + result.stderr;
  assert(info.includes("Authority=Developer ID Application: Robinson Sample (" + TEAM + ")"));
  assert(info.includes("TeamIdentifier=" + TEAM) && info.includes("Timestamp="));
  assert(info.includes("(runtime)") && info.includes("Identifier=" + row.identifier));
  assert.equal(execFileSync("/usr/bin/lipo", ["-archs", file], options).trim(), "arm64");
  return { signatureInfoSha256: sha(info), teamId: TEAM, nativeArm64: true };
}

function verifyRetainedNative(app, receipt, signatureCheck = checkSignature) {
  unlinked(app);
  assert.equal(fs.realpathSync(app), app);
  const rows = retainedRows(receipt);
  for (const [directory, names] of [
    [RUNTIME + "/assets/darwin-arm64", SHERPA_NAMES],
    [DUPLICATE_RUNTIME + "/assets/darwin-arm64", SHERPA_NAMES],
    [ONNX, ONNX_NAMES],
  ]) {
    unlinked(path.join(app, directory));
    assert.deepEqual(
      fs.readdirSync(path.join(app, directory)).sort(),
      [...names].sort(),
      "Native inventory changed",
    );
  }
  const descriptorFile = path.join(app, RUNTIME, "source.json");
  unlinked(descriptorFile);
  const descriptor = JSON.parse(fs.readFileSync(descriptorFile));
  assert.equal(descriptor.schemaVersion, 1);
  assert.equal(descriptor.sherpaVersion, "1.12.28");
  const duplicateDescriptorFile = path.join(app, DUPLICATE_RUNTIME, "source.json");
  unlinked(duplicateDescriptorFile);
  assert.deepEqual(
    JSON.parse(fs.readFileSync(duplicateDescriptorFile)),
    descriptor,
    "Duplicate native descriptor changed",
  );
  const record = descriptor.targets["darwin-arm64"];
  assert.equal(record.qualification, "qualified");
  const expected = new Map(receipt.files.map((row) => [row.name, row]));
  const fields = (row) => ({ name: row.name, bytes: row.bytes, sha256: row.sha256 });
  assert.deepEqual(
    record.files.map(fields).sort((a, b) => a.name.localeCompare(b.name)),
    SHERPA_NAMES.map((name) => fields(expected.get(name))).sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
  );
  assert.deepEqual(
    record.onnxFiles.map(fields).sort((a, b) => a.name.localeCompare(b.name)),
    ONNX_NAMES.map((name) =>
      Object.assign({}, fields(expected.get(name)), { name: "bin/napi-v6/darwin/arm64/" + name }),
    ).sort((a, b) => a.name.localeCompare(b.name)),
  );
  return rows.map((row) => {
    const file = path.join(app, row.relative);
    unlinked(file);
    const stat = fs.lstatSync(file);
    assert(stat.isFile() && stat.size === row.bytes);
    assert.equal(sha(fs.readFileSync(file)), row.sha256, "Signed native file changed");
    return Object.assign(
      {},
      { path: row.relative, sha256: row.sha256, bytes: row.bytes },
      signatureCheck(file, row),
    );
  });
}

function createConfig({ stage, expectedApp, receiptFile, receiptSha256, evidence }) {
  assert.equal(process.platform, "darwin");
  assert.equal(process.arch, "arm64");
  assert.equal(process.env.PASEO_DESKTOP_SMOKE, "1", "Mandatory native smoke must remain enabled");
  for (const directory of [stage, evidence]) {
    unlinked(directory);
    assert.equal(fs.realpathSync(directory), directory);
  }
  assert.equal(
    expectedApp,
    path.join(stage, "app/packages/desktop/release/mac-arm64/Lyre Foundation.app"),
  );
  const receipt = loadReceipt(receiptFile, receiptSha256);
  const desktop = path.join(stage, "app/packages/desktop");
  const base = require(path.join(desktop, "electron-builder.updates.cjs"));
  const originalPack = require(path.join(desktop, "scripts/after-pack.js")).default;
  const originalSign = require(path.join(desktop, "scripts/after-sign.js")).default;
  function contextApp(context) {
    assert.equal(context.electronPlatformName, "darwin");
    assert.equal(context.arch, 3);
    assert.equal(context.packager.appInfo.productFilename, "Lyre Foundation");
    assert.equal(path.join(context.appOutDir, "Lyre Foundation.app"), expectedApp);
    return expectedApp;
  }
  function record(phase, context) {
    const current = loadReceipt(receiptFile, receiptSha256);
    const native = verifyRetainedNative(contextApp(context), current);
    fs.writeFileSync(
      path.join(evidence, phase + ".json"),
      JSON.stringify({ phase, receiptSha256, native, passed: true }, null, 2) + "\n",
      { flag: "wx" },
    );
  }
  return {
    ...base,
    extends: path.join(desktop, "electron-builder.yml"),
    forceCodeSigning: true,
    mac: { ...base.mac, notarize: false, signIgnore: exactSigningPatterns(expectedApp, receipt) },
    afterPack: async (context) => {
      // Original legal/personal-data/native-helper and preparation guards execute first.
      await originalPack(context);
      record("before-app-signing", context);
    },
    afterSign: async (context) => {
      record("after-app-signing", context);
      await originalSign(context);
      record("after-signed-smoke", context);
    },
  };
}

module.exports = {
  loadReceipt,
  retainedRows,
  exactSigningPatterns,
  verifyRetainedNative,
  createConfig,
};
