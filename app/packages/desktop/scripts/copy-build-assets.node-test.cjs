const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const names = [
  "claude.json",
  "codex.json",
  "copilot.json",
  "omp.json",
  "opencode-v1.json",
  "opencode.json",
  "pi.json",
];

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "amble-provider-asset-copy-"));
  const desktop = path.join(root, "packages/desktop");
  const daemonAssets = path.join(
    root,
    "packages/server/src/features/providers/provider-install/assets",
  );
  const mirrorAssets = path.join(desktop, "src/features/providers/provider-install/assets");
  const marketplace = path.join(desktop, "src/features/marketplace/assets");
  const script = path.join(desktop, "scripts/copy-marketplace-assets.cjs");
  for (const directory of [daemonAssets, mirrorAssets, marketplace, path.dirname(script)])
    fs.mkdirSync(directory, { recursive: true });
  fs.copyFileSync(path.join(__dirname, "copy-marketplace-assets.cjs"), script);
  const source = path.join(
    __dirname,
    "../../server/src/features/providers/provider-install/assets",
  );
  const mirror = path.join(__dirname, "../src/features/providers/provider-install/assets");
  assert.deepEqual(fs.readdirSync(source).sort(), names);
  assert.deepEqual(fs.readdirSync(mirror).sort(), names);
  for (const name of names) {
    assert.deepEqual(
      fs.readFileSync(path.join(source, name)),
      fs.readFileSync(path.join(mirror, name)),
    );
    fs.copyFileSync(path.join(source, name), path.join(daemonAssets, name));
    fs.copyFileSync(path.join(mirror, name), path.join(mirrorAssets, name));
  }
  fs.writeFileSync(path.join(marketplace, "fixture-tools.json"), '{"tools":[]}\n');
  return { root, desktop, daemonAssets, mirrorAssets, marketplace, script };
}

function execute(f) {
  return spawnSync(process.execPath, [f.script], {
    cwd: f.root,
    encoding: "utf8",
    windowsHide: true,
    timeout: 10_000,
  });
}

test("copies all seven matching provider assets through the actual script", () => {
  const f = fixture();
  const result = execute(f);
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  const target = path.join(f.desktop, "dist/features/providers/provider-install/assets");
  assert.deepEqual(fs.readdirSync(target).sort(), names);
  for (const name of names)
    assert.deepEqual(
      fs.readFileSync(path.join(target, name)),
      fs.readFileSync(path.join(f.daemonAssets, name)),
    );
  assert.equal(
    fs.readFileSync(
      path.join(f.desktop, "dist/features/marketplace/assets/fixture-tools.json"),
      "utf8",
    ),
    '{"tools":[]}\n',
  );
});

test("rejects an unknown provider filename", () => {
  const f = fixture();
  fs.writeFileSync(path.join(f.daemonAssets, "aaa-unknown.json"), "{}\n");
  fs.writeFileSync(path.join(f.mirrorAssets, "aaa-unknown.json"), "{}\n");
  const result = execute(f);
  assert.equal(result.error, undefined);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unexpected provider build asset/);
});

test("rejects a differing opencode-v1 Desktop mirror", () => {
  const f = fixture();
  fs.appendFileSync(path.join(f.mirrorAssets, "opencode-v1.json"), " \n");
  const result = execute(f);
  assert.equal(result.error, undefined);
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /Desktop provider lock mirror differs from daemon source: opencode-v1\.json/,
  );
});

test("retains the unknown marketplace filename denial", () => {
  const f = fixture();
  fs.writeFileSync(path.join(f.marketplace, "unknown.txt"), "fixture\n");
  const result = execute(f);
  assert.equal(result.error, undefined);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unexpected marketplace build asset/);
});
