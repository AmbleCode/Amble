import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import {
  GENERATED_PATH,
  renderNativePageHelpers,
  verifyNativePageHelpers,
} from "./generate-native-page-helpers.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const feature = "src/features/remote-desktop/remote-app/";
function fixture(t) {
  const target = mkdtempSync(join(tmpdir(), "amble-native-page-source-"));
  t.after(() => rmSync(target, { recursive: true, force: true }));
  mkdirSync(join(target, feature), { recursive: true });
  for (const name of ["signals.ts", "playback-freshness.ts", "pointer-mode.ts", "wheel-steps.ts"])
    copyFileSync(join(root, feature, name), join(target, feature, name));
  // The generator also selects the frame helper from its sibling feature.
  mkdirSync(join(target, "src/features/agent-session/view-focus"), { recursive: true });
  copyFileSync(
    join(root, "src/features/agent-session/view-focus/frame.ts"),
    join(target, "src/features/agent-session/view-focus/frame.ts"),
  );
  return target;
}

test("generation is deterministic and matches the checked-in static source", (t) => {
  const target = fixture(t);
  const first = renderNativePageHelpers(target);
  assert.equal(renderNativePageHelpers(target), first);
  writeFileSync(join(target, GENERATED_PATH), first);
  verifyNativePageHelpers(target);
  verifyNativePageHelpers(root);
});

test("changed typed behavior refuses stale output without rewriting it", (t) => {
  const target = fixture(t);
  const output = renderNativePageHelpers(target);
  writeFileSync(join(target, GENERATED_PATH), output);
  const owner = join(target, feature, "pointer-mode.ts");
  writeFileSync(
    owner,
    readFileSync(owner, "utf8").replace(
      "function createTrackpadPointer(",
      "function createTrackpadPointer(/* changed typed owner */",
    ),
  );
  assert.throws(() => verifyNativePageHelpers(target), /NATIVE_PEER_SOURCE_STALE/);
  assert.equal(readFileSync(join(target, GENERATED_PATH), "utf8"), output);
});

test("tampered executable source fails even with its original metadata", (t) => {
  const target = fixture(t);
  const output = renderNativePageHelpers(target);
  const tampered = output.replace(
    "createNativePlaybackFreshness(input)",
    "createNativePlaybackFreshness(untrusted)",
  );
  assert.notEqual(tampered, output);
  writeFileSync(join(target, GENERATED_PATH), tampered);
  assert.throws(() => verifyNativePageHelpers(target), /NATIVE_PEER_SOURCE_STALE/);
});

test("missing output fails closed", (t) => {
  assert.throws(() => verifyNativePageHelpers(fixture(t)), /NATIVE_PEER_SOURCE_STALE/);
});

test("bindings are portable across checkout LF and CRLF filters", (t) => {
  const target = fixture(t);
  const output = renderNativePageHelpers(target);
  for (const name of ["signals.ts", "playback-freshness.ts", "pointer-mode.ts", "wheel-steps.ts"]) {
    const owner = join(target, feature, name);
    writeFileSync(owner, readFileSync(owner, "utf8").replaceAll("\n", "\r\n"));
  }
  assert.equal(renderNativePageHelpers(target), output);
  writeFileSync(join(target, GENERATED_PATH), output.replaceAll("\n", "\r\n"));
  verifyNativePageHelpers(target);
});

test("missing typed helper is rejected instead of generating a partial page", (t) => {
  const target = fixture(t);
  const owner = join(target, feature, "signals.ts");
  writeFileSync(
    owner,
    readFileSync(owner, "utf8").replace(
      "function sanitizeInboundVideoStats(",
      "function removedSanitizer(",
    ),
  );
  assert.throws(() => renderNativePageHelpers(target), /NATIVE_PEER_HELPER_MISSING/);
});

test("production minification retains executable strings without runtime serialization", async () => {
  const esbuild = createRequire(import.meta.url)("esbuild");
  const source = renderNativePageHelpers();
  const published = esbuild.transformSync(source, {
    loader: "ts",
    format: "cjs",
    minify: true,
    target: "es2020",
  }).code;
  const module = { exports: {} };
  runInNewContext(published, { module, exports: module.exports });
  const helpers = module.exports;
  assert.doesNotMatch(helpers.NATIVE_FRESHNESS_FACTORY_SOURCE, /\[bytecode\]/);
  const timers = new Set();
  const monitor = runInNewContext(helpers.NATIVE_FRESHNESS_FACTORY_SOURCE, {
    setTimeout: (callback) => {
      timers.add(callback);
      return callback;
    },
    clearTimeout: (callback) => timers.delete(callback),
  })({ readStats: async () => [], reattach: () => {}, canRecover: () => false, onState: () => {} });
  for (let index = 0; index < 4; index++) await Promise.resolve();
  assert.equal(timers.size, 1);
  monitor.stop();
  assert.equal(timers.size, 0);
  const create = runInNewContext(
    helpers.NATIVE_TRACKPAD_POINTER_SOURCE + "\ncreateTrackpadPointer",
  );
  const events = [];
  const pointer = create(
    (event) => events.push(event),
    () => {},
    () => {},
  );
  pointer.setDragging(true);
  pointer.release();
  assert.deepEqual(
    events.map((event) => event.down),
    [true, false],
  );
});

test("normal app-dependency preparations validate generated bindings first", () => {
  const workspace = JSON.parse(readFileSync(join(root, "../../package.json"), "utf8"));
  for (const key of ["build:app-deps", "build:app-deps:clean"])
    assert.ok(
      workspace.scripts[key].startsWith("npm run native-peer:check --workspace=@getpaseo/app && "),
    );
  const app = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  assert.equal(
    app.scripts["native-peer:check"],
    "node scripts/generate-native-page-helpers.mjs --check",
  );
});
