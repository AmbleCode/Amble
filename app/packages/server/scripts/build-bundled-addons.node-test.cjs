const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { buildBundledAddons, SHIPPED_ADDON_IDS } = require("./build-bundled-addons.cjs");

const OUTPUT = path.resolve(__dirname, "../dist/server/addons");

function readServerList(name) {
  const source = fs.readFileSync(
    path.resolve(__dirname, "../src/server/plugins/builtin/addons.ts"),
    "utf8",
  );
  const start = source.indexOf(`export const ${name}`);
  assert.ok(start >= 0, `${name} is declared`);
  const open = source.indexOf("= [", start) + 2;
  const close = source.indexOf("]", open);
  return [...source.slice(open, close).matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

test("the shipped add-ons are built as JavaScript with their manifest", () => {
  assert.deepEqual(buildBundledAddons(), ["genui"]);
  const genui = path.join(OUTPUT, "genui");
  for (const name of ["amble-plugin.json", "index.client.js", "index.server.js", "LICENSE"]) {
    assert.ok(fs.existsSync(path.join(genui, name)), name);
  }
  const typescript = fs
    .readdirSync(OUTPUT, { recursive: true })
    .filter((name) => /\.(?:[cm]?ts|tsx)$/.test(name));
  assert.deepEqual(typescript, []);
});

test("every desktop package ships the built add-on folder", () => {
  for (const config of ["electron-builder.yml", "electron-builder.mas.cjs"]) {
    const builder = fs.readFileSync(path.resolve(__dirname, "../../desktop", config), "utf8");
    assert.match(builder, /\.\.\/server\/dist\/server\/addons/, config);
  }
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
