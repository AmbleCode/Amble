const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { buildBundledAddons, SHIPPED_ADDON_IDS } = require("./build-bundled-addons.cjs");

const OUTPUT = path.resolve(__dirname, "../dist/bundled-addons");

function readServerList(name) {
  const source = fs.readFileSync(
    path.resolve(__dirname, "../../server/src/server/plugins/builtin/addons.ts"),
    "utf8",
  );
  const start = source.indexOf(`export const ${name}`);
  assert.ok(start >= 0, `${name} is declared`);
  const open = source.indexOf("= [", start) + 2;
  const close = source.indexOf("]", open);
  return [...source.slice(open, close).matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

function files(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const next = path.join(directory, entry.name);
    return entry.isDirectory() ? files(next) : [next];
  });
}

const SOURCE = path.resolve(__dirname, "../../../extensions");

test("an add-on's declared runtime dependencies ship beside it", () => {
  const ids = buildBundledAddons();
  assert.ok(ids.length > 0);
  // The daemon bundles the add-on from its own folder; a declared dependency that is not copied
  // fails the load with `Could not resolve "<package>"`. No shipped add-on declares one today.
  for (const id of ids) {
    const manifest = JSON.parse(fs.readFileSync(path.join(SOURCE, id, "package.json"), "utf8"));
    for (const dependency of Object.keys(manifest.dependencies ?? {})) {
      const copied = path.join(OUTPUT, id, "node_modules", dependency, "package.json");
      assert.ok(fs.existsSync(copied), `${dependency} is copied into ${id}`);
    }
  }
});

test("copied dependencies carry no TypeScript, source maps or nested installs", () => {
  const ids = buildBundledAddons();
  for (const id of ids) {
    const modules = path.join(OUTPUT, id, "node_modules");
    if (!fs.existsSync(modules)) continue;
    for (const file of files(modules)) {
      assert.doesNotMatch(file, /\.d\.[cm]?ts$|\.tsx?$|\.map$/, file);
    }
  }
});

test("the packaged add-on list matches the server's bundled add-on list", () => {
  assert.deepEqual([...SHIPPED_ADDON_IDS].sort(), readServerList("BUNDLED_ADDON_IDS").sort());
});

test("only the shipped add-ons are emitted", () => {
  const ids = buildBundledAddons();
  assert.deepEqual([...ids].sort(), [...SHIPPED_ADDON_IDS].sort());
  for (const unbundled of readServerList("UNBUNDLED_ADDON_IDS")) {
    assert.ok(!fs.existsSync(path.join(OUTPUT, unbundled)), `${unbundled} is not shipped`);
  }
});
