"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { loadReceipt, retainedRows, exactSigningPatterns, verifyRetainedNative } = require(
  process.env.LYRE_RETENTION_TEST_IMPLEMENTATION || "./retain-signed-native.cjs",
);
const sha = (value) => crypto.createHash("sha256").update(value).digest("hex");
const names = [
  "libsherpa-onnx-c-api.dylib",
  "libsherpa-onnx-cxx-api.dylib",
  "sherpa-onnx.node",
  "libonnxruntime.1.23.2.dylib",
  "onnxruntime_binding.node",
];
function fixture(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "lyre-signed-retention-"));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const app = path.join(root, "build[1]", "Lyre Foundation.app");
  const files = names.map((name) => {
    const bytes = Buffer.from("synthetic-test:" + name);
    return {
      name,
      bytes: bytes.length,
      sha256: sha(bytes),
      signatureVerified: true,
      equivalence: { equal: true },
      identifier: "net.lyrestudio.lyre.desktop.native-speech." + name.replaceAll("_", "-"),
    };
  });
  const receipt = {
    schemaVersion: 1,
    target: "darwin-arm64",
    teamId: "TEAMID0000",
    success: true,
    originalSearchListRestored: true,
    temporaryKeychainRemoved: true,
    donorsPreserved: true,
    files,
  };
  const rows = retainedRows(receipt);
  for (const row of rows) {
    const file = path.join(app, row.relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "synthetic-test:" + row.name);
  }
  // Always create the emitted duplicate layout, even when testing the old control.
  const duplicate = path.join(
    app,
    "Contents/Resources/app.asar.unpacked/node_modules/@getpaseo/server/dist/src/server/speech/providers/local/sherpa/native-runtime",
  );
  fs.mkdirSync(path.join(duplicate, "assets/darwin-arm64"), { recursive: true });
  for (const name of names.slice(0, 4))
    fs.writeFileSync(path.join(duplicate, "assets/darwin-arm64", name), "synthetic-test:" + name);
  const runtime = path.dirname(path.dirname(path.dirname(path.join(app, rows[0].relative))));
  const fields = (r) => ({ name: r.name, sha256: r.sha256, bytes: r.bytes });
  const descriptor = {
    schemaVersion: 1,
    sherpaVersion: "1.12.28",
    targets: {
      "darwin-arm64": {
        qualification: "qualified",
        files: files.slice(0, 4).map(fields),
        onnxFiles: [files[3], files[4]].map((r) =>
          Object.assign({}, fields(r), { name: "bin/napi-v6/darwin/arm64/" + r.name }),
        ),
      },
    },
  };
  const descriptorFile = path.join(runtime, "source.json");
  const duplicateDescriptorFile = path.join(duplicate, "source.json");
  const save = () => {
    fs.writeFileSync(descriptorFile, JSON.stringify(descriptor));
    fs.writeFileSync(duplicateDescriptorFile, JSON.stringify(descriptor));
  };
  save();
  return {
    root,
    app,
    receipt,
    rows,
    descriptor,
    descriptorFile,
    duplicate,
    duplicateDescriptorFile,
    save,
  };
}
test("exact nine absolute patterns retain only intended files, with regex metacharacters escaped", (t) => {
  const f = fixture(t);
  const patterns = exactSigningPatterns(f.app, f.receipt).map((p) => new RegExp(p));
  assert.equal(patterns.length, 9);
  for (const row of f.rows) {
    const file = path.join(f.app, row.relative);
    assert.equal(patterns.filter((p) => p.test(file)).length, 1);
    for (const bad of [
      file + ".other",
      file + "/child",
      "prefix" + file,
      file.replace("arm64", "x64"),
      file.replace("build[1]", "build1"),
    ])
      assert(!patterns.some((p) => p.test(bad)));
  }
});
test("full hashes, exact descriptor and nine signature checks all required", (t) => {
  const f = fixture(t);
  let checks = 0;
  const r = verifyRetainedNative(f.app, f.receipt, () => {
    checks++;
    return { fixtureSignatureChecked: true };
  });
  assert.equal(r.length, 9);
  assert.equal(checks, 9);
});
test("changed signed byte denies without updating descriptor", (t) => {
  const f = fixture(t);
  fs.appendFileSync(path.join(f.app, f.rows[0].relative), "changed");
  assert.throws(() => verifyRetainedNative(f.app, f.receipt, () => ({})));
});
test("unknown member and missing member deny", (t) => {
  const f = fixture(t);
  const first = path.join(f.app, f.rows[0].relative);
  const extra = path.join(path.dirname(first), "unknown.dylib");
  fs.writeFileSync(extra, "extra");
  assert.throws(
    () => verifyRetainedNative(f.app, f.receipt, () => ({})),
    /Native inventory changed/,
  );
  fs.unlinkSync(extra);
  fs.unlinkSync(first);
  assert.throws(
    () => verifyRetainedNative(f.app, f.receipt, () => ({})),
    /Native inventory changed/,
  );
});
test("pending or mismatched full-file descriptor cannot be retained", (t) => {
  const f = fixture(t);
  f.descriptor.targets["darwin-arm64"].qualification = "pending";
  f.save();
  assert.throws(() => verifyRetainedNative(f.app, f.receipt, () => ({})));
  f.descriptor.targets["darwin-arm64"].qualification = "qualified";
  f.descriptor.targets["darwin-arm64"].files[0].sha256 = "0".repeat(64);
  f.save();
  assert.throws(() => verifyRetainedNative(f.app, f.receipt, () => ({})));
});
test("native symlink denies while preserving outside bytes", (t) => {
  const f = fixture(t);
  const first = path.join(f.app, f.rows[0].relative);
  const outside = path.join(f.root, "outside");
  fs.renameSync(first, outside);
  fs.symlinkSync(outside, first);
  assert.throws(
    () => verifyRetainedNative(f.app, f.receipt, () => ({})),
    /Linked native input denied/,
  );
  assert.equal(sha(fs.readFileSync(outside)), f.rows[0].sha256);
});
test("signature verification failure is never converted into retention", (t) => {
  const f = fixture(t);
  assert.throws(
    () =>
      verifyRetainedNative(f.app, f.receipt, () => {
        throw new Error("SIGNATURE_INVALID");
      }),
    /SIGNATURE_INVALID/,
  );
});
test("Intel, incomplete keychain cleanup, and duplicate inventory deny", (t) => {
  const f = fixture(t);
  for (const changes of [
    { target: "darwin-x64" },
    { temporaryKeychainRemoved: false },
    { files: [f.receipt.files[0], ...f.receipt.files.slice(0, 4)] },
  ])
    assert.throws(() => retainedRows({ ...f.receipt, ...changes }));
});
test("external receipt must match separately recorded digest", (t) => {
  const f = fixture(t);
  const file = path.join(f.root, "receipt.json");
  fs.writeFileSync(file, JSON.stringify(f.receipt));
  const hash = sha(fs.readFileSync(file));
  assert.equal(loadReceipt(file, hash).target, "darwin-arm64");
  fs.appendFileSync(file, " ");
  assert.throws(() => loadReceipt(file, hash), /Signing receipt changed/);
});

for (const name of names.slice(0, 3)) {
  test("duplicate full-hash change denied: " + name, (t) => {
    const f = fixture(t),
      file = path.join(f.duplicate, "assets/darwin-arm64", name);
    const bytes = fs.readFileSync(file);
    bytes[0] ^= 1;
    fs.writeFileSync(file, bytes);
    assert.throws(
      () => verifyRetainedNative(f.app, f.receipt, () => ({})),
      /Signed native file changed/,
    );
  });
}
test("duplicate missing member and unknown member deny", (t) => {
  const f = fixture(t),
    dir = path.join(f.duplicate, "assets/darwin-arm64"),
    missing = path.join(dir, names[0]);
  fs.unlinkSync(missing);
  assert.throws(
    () => verifyRetainedNative(f.app, f.receipt, () => ({})),
    /Native inventory changed/,
  );
  fs.writeFileSync(missing, "synthetic-test:" + names[0]);
  fs.writeFileSync(path.join(dir, "unknown.node"), "unknown");
  assert.throws(
    () => verifyRetainedNative(f.app, f.receipt, () => ({})),
    /Native inventory changed/,
  );
});
test("duplicate descriptor mismatch denies", (t) => {
  const f = fixture(t),
    changed = JSON.parse(fs.readFileSync(f.duplicateDescriptorFile));
  changed.targets["darwin-arm64"].files[0].sha256 = "0".repeat(64);
  fs.writeFileSync(f.duplicateDescriptorFile, JSON.stringify(changed));
  assert.throws(
    () => verifyRetainedNative(f.app, f.receipt, () => ({})),
    /Duplicate native descriptor changed/,
  );
});
test("duplicate symlink denied, outside bytes preserved", (t) => {
  const f = fixture(t),
    file = path.join(f.duplicate, "assets/darwin-arm64", names[0]),
    outside = path.join(f.root, "duplicate-outside");
  fs.renameSync(file, outside);
  fs.symlinkSync(outside, file);
  assert.throws(
    () => verifyRetainedNative(f.app, f.receipt, () => ({})),
    /Linked native input denied/,
  );
  assert.equal(sha(fs.readFileSync(outside)), f.receipt.files[0].sha256);
});
test("duplicate signature rejection propagates, even for approved full bytes", (t) => {
  const f = fixture(t);
  assert.throws(
    () =>
      verifyRetainedNative(f.app, f.receipt, (file) => {
        if (path.dirname(file) === path.join(f.duplicate, "assets", "darwin-arm64"))
          throw new Error("DUPLICATE_SIGNATURE_INVALID");
        return {};
      }),
    /DUPLICATE_SIGNATURE_INVALID/,
  );
});
test("only observed three new copies are retained; adjacent ONNX remains normally signed", (t) => {
  const f = fixture(t),
    patterns = exactSigningPatterns(f.app, f.receipt).map((p) => new RegExp(p));
  const directory = path.join(f.duplicate, "assets/darwin-arm64");
  for (const name of names.slice(0, 3))
    assert.equal(patterns.filter((p) => p.test(path.join(directory, name))).length, 1);
  for (const name of [
    "libonnxruntime.1.23.2.dylib",
    "unknown.node",
    "libsherpa-onnx-c-api.dylib.other",
  ])
    assert(!patterns.some((p) => p.test(path.join(directory, name))));
  assert(!patterns.some((p) => p.test(directory)));
});
