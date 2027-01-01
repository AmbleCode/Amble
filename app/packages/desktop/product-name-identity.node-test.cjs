// The product name is display only. Install identity (appId, registry keys, updater cache,
// profile folder) must not move when productName changes from the legacy "Lyre Studio" to
// "Lyre" and then to "Amble", and the Windows executable moves Lyre Foundation.exe -> Lyre.exe
// -> Amble.exe in place. See docs/implementation/product-name-lyre-20261027.md and
// docs/implementation/windows-executable-amble-20261106.md.
const assert = require("node:assert/strict");
const test = require("node:test");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { load } = require("js-yaml");
const { AppInfo } = require("app-builder-lib/out/appInfo");
const { getWindowsInstallationDirName } = require("app-builder-lib/out/targets/targetUtil");
const { UUID } = require("builder-util-runtime");

// electron-builder's NSIS namespace; the install/uninstall registry key derives from appId.
const NSIS_NAMESPACE = "50e065bc-3134-11e6-9bab-38c9862bdaf3";
// Pinned: it is the registry key every 0.1.x install already uses (ADR-0092 keeps it).
const REGISTRY_GUID = "dc267303-88a2-5ad2-96cf-09511a954944";

const config = load(readFileSync(path.join(__dirname, "electron-builder.yml"), "utf8"));
const metadata = JSON.parse(readFileSync(path.join(__dirname, "package.json"), "utf8"));
const LEGACY_PRODUCT_NAME = "Lyre Studio";

function identity(productName, platform) {
  const appInfo = new AppInfo(
    { config: { ...config, productName }, metadata },
    undefined,
    config[platform],
  );
  return {
    id: appInfo.id,
    productFilename: appInfo.productFilename,
    installDirectory: getWindowsInstallationDirName(appInfo, true),
    uninstaller: `Uninstall ${appInfo.productFilename}.exe`,
    updaterCache: appInfo.updaterCacheDirName,
    display: appInfo.sanitizedProductName,
  };
}

test("renaming the product to Amble leaves install identity unchanged on every platform", () => {
  assert.equal(config.productName, "Amble");
  for (const platform of ["win", "mac", "linux"]) {
    const before = identity(LEGACY_PRODUCT_NAME, platform);
    const after = identity(config.productName, platform);
    assert.equal(before.display, "Lyre Studio");
    assert.equal(after.display, "Amble");
    for (const key of [
      "id",
      "productFilename",
      "installDirectory",
      "uninstaller",
      "updaterCache",
    ]) {
      assert.equal(after[key], before[key], `${platform}: ${key} must survive the rename`);
    }
  }
  const windows = identity(config.productName, "win");
  assert.equal(windows.id, "net.lyrestudio.lyre.desktop");
  // Windows fresh installs use the Amble executable, folder and uninstaller (ADR-0092 moved
  // them from Lyre Foundation to Lyre; the Amble rename moved them again).
  assert.equal(windows.productFilename, "Amble");
  assert.equal(windows.installDirectory, "Amble");
  assert.equal(windows.uninstaller, "Uninstall Amble.exe");
  // macOS is the Amble.app bundle (it was Lyre Foundation.app through 0.2.6, same appId); Linux
  // keeps the lyre executable until an Amble build is verified there.
  assert.equal(identity(config.productName, "mac").productFilename, "Amble");
  assert.equal(identity(config.productName, "linux").productFilename, "lyre");
});

test("the registry key, AUMID and updater cache survive the executable rename", () => {
  const info = new AppInfo({ config, metadata }, undefined, config.win);
  assert.equal(info.id, "net.lyrestudio.lyre.desktop");
  assert.equal(UUID.v5(info.id, UUID.parse(NSIS_NAMESPACE)), REGISTRY_GUID);
  // A different appId would create a second Add/Remove entry and orphan the update cache.
  assert.equal(info.updaterCacheDirName, "@getpaseodesktop-updater");
  // The profile is never removed by the uninstaller (the data folder keeps its old name).
  assert.equal(config.nsis.deleteAppDataOnUninstall, undefined);
  assert.equal(config.nsis.guid, undefined);
});

test("an install made by an earlier name upgrades in place: the identity it is found by is unchanged", () => {
  // The Windows installer finds the existing install through the registry key derived from
  // appId, reads InstallLocation from it, and the updater caches under the package name.
  // Compare the shipped config with the configurations that produced Lyre.exe and
  // Lyre Foundation.exe installs.
  const generations = [
    { productName: "Lyre", win: { ...config.win, executableName: "Lyre" } },
    { productName: "Lyre", win: { ...config.win, executableName: "Lyre Foundation" } },
    { productName: "Lyre Studio", win: { ...config.win, executableName: "Lyre Foundation" } },
  ];
  const current = new AppInfo({ config, metadata }, undefined, config.win);
  for (const earlier of generations) {
    const old = new AppInfo(
      { config: { ...config, productName: earlier.productName, win: earlier.win }, metadata },
      undefined,
      earlier.win,
    );
    assert.equal(current.id, old.id, "appId must not change");
    assert.equal(
      UUID.v5(current.id, UUID.parse(NSIS_NAMESPACE)),
      UUID.v5(old.id, UUID.parse(NSIS_NAMESPACE)),
    );
    assert.equal(current.updaterCacheDirName, old.updaterCacheDirName);
    // The executable, and so the uninstaller and fresh-install folder, is what changes.
    assert.notEqual(current.productFilename, old.productFilename);
  }
  assert.equal(config.nsis.guid, undefined);
  assert.equal(config.nsis.deleteAppDataOnUninstall, undefined);
  assert.equal(config.nsis.perMachine, false);
  assert.equal(config.nsis.oneClick, false);
});

test("the profile folder is moved by name and the credential store name stays", () => {
  const source = readFileSync(path.join(__dirname, "src", "product-identity.ts"), "utf8");
  // The folder is copied to the new name by profile-rename.ts; both names are literals.
  assert.match(source, /DESKTOP_PROFILE_NAME = "Amble Desktop"/);
  assert.match(source, /PREVIOUS_DESKTOP_PROFILE_NAME = "Lyre Foundation"/);
  assert.match(source, /DESKTOP_STORAGE_APP_NAME = "Lyre Studio"/);
  assert.match(source, /DESKTOP_DISPLAY_NAME = "Amble"/);
});

test("the Windows installer is named Amble-Setup and the update feed is unchanged", () => {
  assert.equal(config.win.artifactName, "Amble-Setup-${version}-${arch}.${ext}");
  assert.equal(config.publish, null);
  const updates = require("./electron-builder.updates.cjs");
  assert.equal(updates.extends, "./electron-builder.yml");
  assert.equal(updates.win.publish.owner, "AmbleCode");
  assert.equal(updates.win.publish.repo, "Amble");
  assert.equal(updates.win.artifactName, undefined, "the updates config inherits the name");
  // electron-builder writes latest.yml from this template; with a GitHub publish target the
  // updater downloads whatever file name the feed lists, so the feed follows the template.
  assert.equal(
    new AppInfo({ config, metadata }, undefined, config.win).updaterCacheDirName,
    "@getpaseodesktop-updater",
  );
});

test("nothing pins the NSIS or Linux identity to the product name", () => {
  // The install and uninstall registry keys derive from appId unless nsis.guid is set.
  assert.equal(config.nsis.guid, undefined);
  assert.equal(config.nsis.oneClick, false);
  assert.equal(config.executableName, undefined);
  // Linux packages keep one package ID, so apt/rpm upgrade the old install in place.
  assert.equal(config.deb.packageName, "lyre-foundation");
  assert.equal(config.rpm.packageName, "lyre-foundation");
  // Artifact names, the stable AppImage name and the protocol schemes are fixed text.
  assert.match(config.win.artifactName, /^Amble-Setup-/);
  assert.match(config.mac.artifactName, /^Amble-/);
  assert.equal(config.appImage.artifactName, "Amble-${arch}.${ext}");
  assert.deepEqual(config.protocols[0].schemes, [
    "amble",
    "amble-foundation",
    "lyre",
    "lyre-foundation",
  ]);
});
