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

test("no add-on ships inside the installer", () => {
  // Owner decision 2026-12-02: Amble Design and Video Editor are downloaded on demand.
  assert.deepEqual([...SHIPPED_ADDON_IDS], []);
  assert.deepEqual(buildBundledAddons(), []);
  assert.deepEqual(fs.existsSync(OUTPUT) ? fs.readdirSync(OUTPUT) : [], []);
});

test("packaging neither builds nor ships the add-on folder", () => {
  const beforePack = fs.readFileSync(path.resolve(__dirname, "before-pack.js"), "utf8");
  assert.doesNotMatch(beforePack, /buildBundledAddons\(/);
  const builder = fs.readFileSync(path.resolve(__dirname, "../electron-builder.yml"), "utf8");
  assert.doesNotMatch(builder, /from: dist\/bundled-addons/);
  const mas = fs.readFileSync(path.resolve(__dirname, "../electron-builder.mas.cjs"), "utf8");
  assert.doesNotMatch(mas, /bundled-addons/);
});

test("the packaged add-on list matches the server's bundled add-on list", () => {
  assert.deepEqual([...SHIPPED_ADDON_IDS].sort(), readServerList("BUNDLED_ADDON_IDS").sort());
});

test("the add-ons that stopped shipping are migrated by the server", () => {
  const unbundled = readServerList("UNBUNDLED_ADDON_IDS");
  for (const id of ["amble-design", "video-editor"]) assert.ok(unbundled.includes(id), id);
  for (const id of unbundled) {
    assert.ok(!fs.existsSync(path.join(OUTPUT, id)), `${id} is not shipped`);
  }
});
