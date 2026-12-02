import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, extname } from "node:path";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { studioExportEvidence } from "./build-evidence.mjs";
import {
  studioSourcePaths,
  studioConfigPaths,
  studioSourceDigest,
  readCachedBundle,
} from "./build-studio.mjs";
import {
  createStudioInventory,
  verifyStudioInventory,
  validateStudioAsset,
  readStudioExport,
} from "./studio-assets.mjs";

const fixture = () =>
  new Map([
    ["index.html", Buffer.from('<div id="root"></div>')],
    ["bootstrap.js", Buffer.from("void 0")],
    ["_expo/static/js/web/main.js", Buffer.from("console.log('studio')")],
  ]);

test("explicit producer evidence is absolute and leaves release-ledger ownership with the caller", () => {
  const date = new Date("2026-10-07T02:00:00.000Z");
  const directory = join(tmpdir(), "amble-studio-owned-evidence");
  const result = studioExportEvidence(join(tmpdir(), "checkout"), directory, date);
  assert.equal(result.candidate, join(directory, "2026-10-07T02-00-00-000Z"));
  assert.equal(result.appendReleaseLedger, false);
  for (const invalid of ["", "relative/evidence", join(directory, "invalid\0name"), null, false, 0])
    assert.throws(() => studioExportEvidence("checkout", invalid, date), {
      message: "AMBLE_STUDIO_EVIDENCE_DIRECTORY_INVALID",
    });
});

test("ordinary exports retain their existing repository evidence and ledger policy", () => {
  const date = new Date("2026-10-07T02:00:00.000Z");
  const repository = join(tmpdir(), "checkout");
  const result = studioExportEvidence(repository, undefined, date);
  assert.equal(
    result.candidate,
    join(repository, "output/vscode-studio/bundles", "2026-10-07T02-00-00-000Z"),
  );
  assert.equal(result.appendReleaseLedger, true);
});

test("an existing file is refused as evidence before a producer can write", () => {
  const directory = mkdtempSync(join(tmpdir(), "amble-studio-evidence-policy-"));
  const file = join(directory, "occupied");
  try {
    writeFileSync(file, "retain");
    assert.throws(() => studioExportEvidence("checkout", file), {
      message: "AMBLE_STUDIO_EVIDENCE_DIRECTORY_INVALID",
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
const bundle = {
  version: 1,
  scripts: ["_expo/static/js/web/main.js"],
  styles: [],
  bootstrap: "bootstrap.js",
};
const sourceDigest = "a".repeat(64);

test("reader source, compiled output and exports invalidate a warm real Studio cache", (t) => {
  const repository = mkdtempSync(join(tmpdir(), "amble-studio-reader-cache-"));
  t.after(() => rmSync(repository, { recursive: true, force: true }));
  const foundation = join(repository, "app"),
    extension = join(foundation, "packages/vscode");
  const file = (path, bytes = "fixture") => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
  };
  for (const path of studioSourcePaths)
    file(join(foundation, path, ...(extname(path) ? [] : ["entry.js"])));
  for (const path of studioConfigPaths) file(join(foundation, path));
  // Always create the reader inputs so dropping one from the actual digest list fails this test.
  const readerPaths = [
    "packages/document-readers/src/reader.ts",
    "packages/document-readers/dist/reader.js",
    "packages/document-readers/package.json",
  ];
  for (const path of readerPaths) file(join(foundation, path), "original reader");
  file(join(repository, "legal/licenses/paseo.txt"));
  file(join(extension, "scripts/runtime-licenses/fixture.txt"));
  const dependencies = [
    "expo-router/build/fork/useLinking.native.js",
    "expo-router/build/getLinkingConfig.js",
    "@react-native-async-storage/async-storage/lib/module/AsyncStorage.js",
  ];
  for (const path of dependencies) file(join(foundation, "node_modules", path));
  file(join(foundation, "node_modules/metro/package.json"), '{"name":"metro"}');
  file(join(foundation, "node_modules/metro/src/Assets.js"));
  file(join(foundation, "node_modules/metro/src/lib/imageSize.js"));
  const options = {
    foundationDirectory: foundation,
    repositoryDirectory: repository,
    extensionDirectory: extension,
    resolveDependency: (name) => join(foundation, "node_modules", name),
    publicConfiguration: null,
  };
  const digest = studioSourceDigest(options);
  const files = fixture();
  const inventory = createStudioInventory(files, bundle, digest);
  const inventoryPath = join(extension, "dist/studio-inventory.json");
  for (const [name, bytes] of files) file(join(extension, "dist/studio", name), bytes);
  file(inventoryPath, JSON.stringify(inventory));
  assert.deepEqual(
    readCachedBundle(inventoryPath, studioSourceDigest(options), extension),
    inventory,
  );
  for (const path of readerPaths) {
    file(join(foundation, path), "changed reader");
    const changed = studioSourceDigest(options);
    assert.notEqual(changed, digest, path);
    assert.equal(readCachedBundle(inventoryPath, changed, extension), undefined, path);
    file(join(foundation, path), "original reader");
  }
  file(join(foundation, "packages/document-readers/src/reader.test.ts"), "tests only");
  file(join(foundation, "packages/document-readers/src/README.md"), "documentation only");
  assert.equal(studioSourceDigest(options), digest);
  assert.deepEqual(readCachedBundle(inventoryPath, digest, extension), inventory);
});

test("binds every web asset and rejects stale packaged bytes", () => {
  const files = fixture();
  const inventory = createStudioInventory(files, bundle, sourceDigest);
  assert.equal(verifyStudioInventory(inventory, (name) => files.get(name)).size, 3);
  files.set(bundle.scripts[0], Buffer.from("changed"));
  assert.throws(
    () => verifyStudioInventory(inventory, (name) => files.get(name)),
    /BINDING_MISMATCH/,
  );
});
test("allows Expo route chunks and refuses lookalike bracket or plus names", () => {
  const hash = "a".repeat(32);
  for (const name of [
    `_expo/static/js/web/[agentId]-${hash}.js`,
    `_expo/static/js/web/[...rest]-${hash}.js`,
    `_expo/static/js/web/+not-found-${hash}.js`,
  ])
    assert.doesNotThrow(() => validateStudioAsset(name, Buffer.from("fixture")), name);
  for (const name of [
    `_expo/static/js/web/[a/b]-${hash}.js`,
    `_expo/static/js/web/[agentId]-short.js`,
    `_expo/static/js/web/[agentId]-${hash}.map`,
    `_expo/static/js/web/[..]-${hash}.js`,
    `_expo/static/js/web/a+b-${hash}.js`,
    `assets/[agentId]-${hash}.js`,
    `_expo/static/js/web/../[agentId]-${hash}.js`,
  ])
    assert.throws(() => validateStudioAsset(name, Buffer.from("fixture")), /PATH_DENIED/, name);
});
test("refuses traversal, secret files, source maps and development sources", () => {
  for (const name of [
    "assets/../config.js",
    "assets/.env",
    "_expo/main.js.map",
    "assets/view.test.js",
    "assets/view.ts",
    "assets\\a.js",
    "arbitrary-worker.js",
  ])
    assert.throws(() => validateStudioAsset(name, Buffer.from("fixture")), /PATH_DENIED/);
  assert.throws(
    () => validateStudioAsset("assets/key.txt", Buffer.from("ghp_" + "x".repeat(36))),
    /PRIVATE_DATA/,
  );
});
test("refuses duplicate inventory and an unbound entry script", () => {
  const files = fixture();
  const inventory = createStudioInventory(files, bundle, sourceDigest);
  inventory.files.push(inventory.files[0]);
  assert.throws(
    () => verifyStudioInventory(inventory, (name) => files.get(name)),
    /INVENTORY_INVALID/,
  );
  assert.throws(
    () => createStudioInventory(files, { ...bundle, scripts: ["assets/absent.js"] }, sourceDigest),
    /BUNDLE_INVALID/,
  );
});
test("walks export resources and rejects accidental owner files before staging", () => {
  const directory = mkdtempSync(join(tmpdir(), "amble-studio-assets-"));
  try {
    writeFileSync(join(directory, "index.html"), "<div id=root></div>");
    mkdirSync(join(directory, "fonts"));
    writeFileSync(join(directory, "fonts/type.woff2"), Buffer.from([1, 2]));
    assert.equal(readStudioExport(directory).size, 2);
    writeFileSync(join(directory, ".npmrc"), "private");
    assert.throws(() => readStudioExport(directory), /PATH_DENIED/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("retains the web archive decoder and WASM while omitting native-only export leaves", () => {
  const directory = mkdtempSync(join(tmpdir(), "amble-studio-archive-assets-"));
  try {
    writeFileSync(join(directory, "index.html"), "<div id=root></div>");
    mkdirSync(join(directory, "archive-preview"));
    for (const name of ["decoder.js", "libarchive.wasm", "manifest.json", "native-decoder.html"])
      writeFileSync(join(directory, "archive-preview", name), "fixture");
    const files = readStudioExport(directory);
    assert.deepEqual([...files.keys()].sort(), [
      "archive-preview/decoder.js",
      "archive-preview/libarchive.wasm",
      "index.html",
    ]);
    for (const name of [
      "archive-preview/other-worker.js",
      "archive-preview/decoder.js.map",
      "archive-preview/nested/decoder.js",
      "archive-preview/../decoder.js",
      "archive-preview/.env",
    ])
      assert.throws(() => validateStudioAsset(name, Buffer.from("fixture")), /PATH_DENIED/);
    assert.throws(
      () => validateStudioAsset("archive-preview/decoder.js", Buffer.from("ghp_" + "x".repeat(36))),
      /PRIVATE_DATA/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("every permitted producer path can be served by the installed Studio shell", async () => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL("../src/studio/html.ts", import.meta.url))],
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
  });
  const { isStudioAssetPath } = await import(
    `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString("base64")}`
  );
  for (const name of [
    "index.html",
    "amble-media-worker.js",
    "fonts/Amble Sans (regular).woff2",
    "assets/@package/icon image.png",
    "_expo/static/js/web/main.js",
    "assets/studio-third-party-notices.txt",
    "archive-preview/decoder.js",
    "archive-preview/libarchive.wasm",
  ]) {
    validateStudioAsset(name, Buffer.from("fixture"));
    assert.equal(isStudioAssetPath(name), true, name);
  }
});
