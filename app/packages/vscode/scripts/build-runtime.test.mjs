import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import vm from "node:vm";
import { buildExtensionRuntime } from "./build-runtime.mjs";

async function fixture(t, source) {
  const directory = await mkdtemp(join(tmpdir(), "amble-runtime-exports-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const packages = join(directory, "packages"),
    root = join(packages, "vscode");
  async function file(path, text) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
  }
  await file(join(root, "src/extension.ts"), source);
  // The source alias would select this broken leaf; the public SDK export
  // intentionally supplies its generated validator only with compiled output.
  await file(
    join(packages, "protocol/src/validation/check.ts"),
    "export {check} from '../generated/missing.js';",
  );
  const sdk = join(directory, "node_modules/@getpaseo");
  await file(
    join(sdk, "protocol/package.json"),
    JSON.stringify({
      name: "@getpaseo/protocol",
      version: "1.0.0",
      type: "module",
      exports: { "./validation/check": "./dist/validation/check.js" },
    }),
  );
  await file(
    join(sdk, "protocol/dist/validation/check.js"),
    "export {check} from '../generated/check.js';",
  );
  await file(
    join(sdk, "protocol/dist/generated/check.js"),
    "export const check=(value)=>value==='approved';",
  );
  await file(join(sdk, "protocol/dist/private.js"), "export const hidden='not exported';");
  await file(join(packages, "relay/src/index.ts"), "export const relay='source alias';");
  await file(
    join(sdk, "relay/package.json"),
    JSON.stringify({
      name: "@getpaseo/relay",
      version: "1.0.0",
      type: "module",
      exports: { ".": "./dist/index.js" },
    }),
  );
  await file(join(sdk, "relay/dist/index.js"), "export const relay='compiled public relay';");
  return { root, packages };
}

test("runtime uses public compiled SDK exports and their generated validators", async (t) => {
  const f = await fixture(
    t,
    "import {check} from '@getpaseo/protocol/validation/check'; import {relay} from '@getpaseo/relay'; export {check,relay};",
  );
  const result = await buildExtensionRuntime(f.root, f.packages);
  const module = { exports: {} };
  vm.runInNewContext(await readFile(join(f.root, "dist/extension.cjs"), "utf8"), {
    module,
    exports: module.exports,
  });
  assert.equal(module.exports.check("approved"), true);
  assert.equal(module.exports.check("denied"), false);
  assert.equal(module.exports.relay, "compiled public relay");
  assert(
    Object.keys(result.metafile.inputs).some((path) => path.endsWith("dist/generated/check.js")),
  );
});

test("runtime refuses SDK files outside the declared public export map", async (t) => {
  const f = await fixture(t, "import {hidden} from '@getpaseo/protocol/private'; export {hidden};");
  await assert.rejects(buildExtensionRuntime(f.root, f.packages), /Could not resolve|not exported/);
});

test("runtime keeps unsupported first-party host internals denied", async (t) => {
  const f = await fixture(t, "import '@getpaseo/server/private';");
  await assert.rejects(buildExtensionRuntime(f.root, f.packages), /Unsupported first-party import/);
});
