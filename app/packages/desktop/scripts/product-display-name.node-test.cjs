const assert = require("node:assert/strict");
const test = require("node:test");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { load } = require("js-yaml");
const { AppInfo } = require("app-builder-lib/out/appInfo");
const { EXECUTABLE_IDENTITY, assertProductDisplayName } = require("./product-display-name.cjs");

const root = path.join(__dirname, "..");
const config = load(readFileSync(path.join(root, "electron-builder.yml"), "utf8"));
const metadata = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));

const PLATFORMS = { mac: "darwin", win: "win32", linux: "linux" };

test("the shipped configuration packages every platform as Amble with its own executable", () => {
  for (const [key, platform] of Object.entries(PLATFORMS)) {
    assertProductDisplayName(new AppInfo({ config, metadata }, undefined, config[key]), platform);
  }
  // ADR-0092 and the 2026-11-06 Amble rename: Windows moved to Amble.exe and macOS to
  // Amble.app; Linux keeps its executable until an Amble build is verified there.
  assert.deepEqual(EXECUTABLE_IDENTITY, {
    win32: "Amble",
    linux: "amble",
    darwin: "Amble",
  });
  assert.equal(config.executableName, undefined);
  assert.equal(config.win.executableName, "Amble");
  assert.equal(config.linux.executableName, "amble");
  assert.equal(config.mac.executableName, "Amble");
  assert.equal(metadata.description, "Amble desktop app");
});

test("a legacy product name or a changed executable identity fails the build", () => {
  const info = (override) =>
    new AppInfo({ config: { ...config, ...override }, metadata }, undefined, config.win);
  assert.throws(
    () => assertProductDisplayName(info({ productName: "Amble Studio" }), "win32"),
    /"Amble"/,
  );
  // The previous name no longer passes either.
  assert.throws(() => assertProductDisplayName(info({ productName: "Amble" }), "win32"), /"Amble"/);
  // A platform that loses its own executableName falls back to productName.
  const withoutExecutable = new AppInfo(
    { config: { ...config, win: { ...config.win, executableName: undefined } }, metadata },
    undefined,
    { ...config.win, executableName: "Amble Foundation" },
  );
  assert.throws(() => assertProductDisplayName(withoutExecutable, "win32"), /executable identity/);
  // Windows keeping an older executable name would not be the Amble.exe install.
  for (const old of ["Amble", "Amble Foundation"]) {
    const stale = new AppInfo({ config, metadata }, undefined, {
      ...config.win,
      executableName: old,
    });
    assert.throws(() => assertProductDisplayName(stale, "win32"), /executable identity/);
  }
  const macRenamed = new AppInfo({ config, metadata }, undefined, { executableName: "Amble" });
  assert.throws(() => assertProductDisplayName(macRenamed, "darwin"), /executable identity/);
  assert.throws(() => assertProductDisplayName(info({}), "freebsd"), /executable identity/);
});
