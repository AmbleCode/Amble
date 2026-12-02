const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  verifyImageDecoderRuntime,
  verifyNativePreviewAssets,
} = require("./check-server-dist-integrity.cjs");

test("preview preflight refuses a server build without the iOS helper sources", (t) => {
  const parent = fs.realpathSync(os.tmpdir());
  const dist = fs.mkdtempSync(path.join(parent, "amble-preview-preflight-"));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(dist)), parent);
    fs.rmSync(dist, { recursive: true, force: true });
  });
  assert.throws(() => verifyNativePreviewAssets(dist), /sources are missing/);
  const root = path.join(
    dist,
    "server/features/app-development/native-app-preview/native/xctest-preview",
  );
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(
    path.join(root, "xctest-preview.manifest.json"),
    JSON.stringify({ files: [{ path: "AmblePreviewTests.swift" }] }),
  );
  assert.throws(() => verifyNativePreviewAssets(dist), /sources are incomplete/);
  fs.writeFileSync(path.join(root, "AmblePreviewTests.swift"), "// helper");
  assert.doesNotThrow(() => verifyNativePreviewAssets(dist));
});

test("the server build copies the iOS helper sources into dist", () => {
  const manifest = require("../../server/package.json");
  assert.match(manifest.scripts["build:lib"], /node scripts\/copy-native-assets\.mjs/);
});

function fixture(t, { version = "0.35.5", name = "sharp", pin = "0.35.5", exports = true } = {}) {
  const parent = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, "amble-decoder-preflight-"));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(root)), parent);
    fs.rmSync(root, { recursive: true, force: true });
  });
  const serverPackagePath = path.join(root, "package.json");
  fs.writeFileSync(serverPackagePath, JSON.stringify({ dependencies: { sharp: pin } }));
  const sharpRoot = path.join(root, "node_modules", "sharp");
  fs.mkdirSync(path.join(sharpRoot, "dist"), { recursive: true });
  fs.writeFileSync(
    path.join(sharpRoot, "package.json"),
    JSON.stringify({
      name,
      version,
      main: "./dist/index.cjs",
      ...(exports ? { exports: "./dist/index.cjs" } : {}),
    }),
  );
  // Resolution must inspect metadata without loading the decoder's native code.
  fs.writeFileSync(
    path.join(sharpRoot, "dist", "index.cjs"),
    'throw new Error("decoder was loaded");',
  );
  return { serverPackagePath };
}

test("decoder preflight resolves a package with private manifest exports without loading it", (t) => {
  const options = fixture(t);
  assert.throws(
    () =>
      require.resolve("sharp/package.json", { paths: [path.dirname(options.serverPackagePath)] }),
    { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" },
  );
  assert.doesNotThrow(() => verifyImageDecoderRuntime(options));
});

test("decoder preflight also accepts a main-entry package", (t) => {
  assert.doesNotThrow(() => verifyImageDecoderRuntime(fixture(t, { exports: false })));
});

test("decoder preflight rejects the wrong version, package identity and non-exact pin", (t) => {
  assert.throws(
    () => verifyImageDecoderRuntime(fixture(t, { version: "0.34.5" })),
    /does not match the qualified pin/,
  );
  assert.throws(() => verifyImageDecoderRuntime(fixture(t, { name: "unrelated" })), /not sharp/);
  assert.throws(() => verifyImageDecoderRuntime(fixture(t, { pin: "^0.35.5" })), /must pin sharp/);
});
