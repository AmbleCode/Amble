const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  PINS,
  peX64,
  verifyPackage,
  safeBatchPath,
  buildWindowsVdd,
} = require("./build-windows-vdd.cjs");
function fixture(t) {
  const parent = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, "amble-windows-vdd-"));
  t.after(() => {
    const target = fs.realpathSync(root);
    assert.equal(path.dirname(target).toLowerCase(), parent.toLowerCase());
    assert.match(path.basename(target), /^amble-windows-vdd-[A-Za-z0-9]+$/);
    assert.equal(target, path.resolve(root));
    fs.rmSync(target, { recursive: true, force: true });
  });
  return root;
}
test("native and package-tool pins bind the same reviewed release bytes", () => {
  const source = fs.readFileSync(
    path.join(
      __dirname,
      "../src/features/remote-desktop/stream-relay/virtual-display/windows-vdd-policy.h",
    ),
    "utf8",
  );
  const nativePins = [...source.matchAll(/L"([A-F0-9]{64})"/g)].map((m) => m[1].toLowerCase());
  assert.deepEqual(nativePins, Object.values(PINS));
  assert.equal(new Set(nativePins).size, 3);
});
test("unreviewed package bytes stop before a compiler can execute", (t) => {
  const root = fixture(t);
  for (const name of Object.keys(PINS)) fs.writeFileSync(path.join(root, name), "altered package");
  assert.throws(() => verifyPackage(root), /VDD_REVIEWED_BYTES_REQUIRED/);
  let called = false;
  assert.throws(
    () =>
      buildWindowsVdd("x64", path.join(root, "output"), {
        packageRoot: root,
        run: () => {
          called = true;
        },
      }),
    /VDD_REVIEWED_BYTES_REQUIRED/,
  );
  assert.equal(called, false);
  assert.equal(fs.existsSync(path.join(root, "output/vdd-build.json")), false);
});
test("missing reviewed package is not replaced by a download or a compiler", (t) => {
  const root = fixture(t);
  let called = false;
  assert.throws(
    () =>
      buildWindowsVdd("x64", path.join(root, "output"), {
        packageRoot: path.join(root, "missing"),
        run: () => {
          called = true;
        },
      }),
    /ENOENT/,
  );
  assert.equal(called, false);
});
test("ARM64 remains unavailable and cannot inherit a stale x64 helper", (t) => {
  const root = fixture(t);
  assert.equal(buildWindowsVdd("arm64", root), null);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, "vdd-build.json"))), {
    arch: "arm64",
    unsupported: true,
    productionQualified: false,
  });
  fs.writeFileSync(path.join(root, "amble-vdd.exe"), "stale x64");
  assert.throws(() => buildWindowsVdd("arm64", root), /VDD_STALE_ARCH_OUTPUT/);
});
test("PE identity rejects wrong architecture, truncated and redirected headers", (t) => {
  const root = fixture(t);
  const file = path.join(root, "helper.exe");
  const bytes = Buffer.alloc(128);
  bytes.writeUInt16LE(0x5a4d);
  bytes.writeUInt32LE(64, 60);
  bytes.writeUInt32LE(0x4550, 64);
  bytes.writeUInt16LE(0x8664, 68);
  fs.writeFileSync(file, bytes);
  assert.equal(peX64(file), true);
  bytes.writeUInt16LE(0xaa64, 68);
  fs.writeFileSync(file, bytes);
  assert.equal(peX64(file), false);
  bytes.writeUInt32LE(0xffffffff, 60);
  fs.writeFileSync(file, bytes);
  assert.equal(peX64(file), false);
  fs.writeFileSync(file, bytes.subarray(0, 12));
  assert.equal(peX64(file), false);
});
test("batch command interpolation refuses shell metacharacters and expansion", () => {
  for (const suffix of [
    "%PATH%",
    "&whoami",
    "|echo",
    '"bad',
    "\ncommand",
    "!VAR!",
    "^bad",
    ">file",
  ])
    assert.throws(() => safeBatchPath(`C:/tools/${suffix}`), /VDD_UNSAFE_TOOL_PATH/);
  assert.match(safeBatchPath("C:/safe path/vcvars64.bat"), /vcvars64\.bat$/);
});
