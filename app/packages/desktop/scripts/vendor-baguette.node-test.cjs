const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { pruneBaguette } = require("./vendor-baguette.cjs");

const resources = "Baguette_Baguette.bundle/Contents/Resources";
function write(root, relative) {
  fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
  fs.writeFileSync(path.join(root, relative), "x");
}

test("drops the accessory identity and keeps the CarPlay guest patch", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "baguette-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  write(root, `${resources}/CarPlayIdentity/identity.pk8`);
  write(root, `${resources}/CarPlaySupport/CarPlaySupport.dylib`);
  pruneBaguette(root);
  assert.equal(fs.existsSync(path.join(root, resources, "CarPlayIdentity")), false);
  assert.ok(fs.existsSync(path.join(root, resources, "CarPlaySupport/CarPlaySupport.dylib")));
});

test("refuses key material anywhere else in a release", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "baguette-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  write(root, `${resources}/Elsewhere/identity.pk8`);
  assert.throws(() => pruneBaguette(root), /key material/u);
});
