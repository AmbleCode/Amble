const { execFileSync } = require("node:child_process");
const { copyFileSync, existsSync, mkdirSync, rmSync } = require("node:fs");
const path = require("node:path");

const APP_NAME = "Set Up Development Tools.app";
const desktop = path.resolve(__dirname, "../..");

function buildMacDevelopmentTools(arch, operations = {}) {
  const {
    run = execFileSync,
    copy = copyFileSync,
    exists = existsSync,
    mkdir = mkdirSync,
    remove = rmSync,
  } = operations;
  if (!["arm64", "x64", "universal"].includes(arch)) {
    throw new Error("Unsupported macOS development-tools architecture.");
  }
  const directory = path.join(desktop, "dist", `development-tools-${arch}`);
  const app = path.join(directory, APP_NAME);
  // Only this generator's exact app under dist may be replaced. Existing signed
  // candidates, output roots, installed tools and user files are never targets.
  if (!path.resolve(app).startsWith(path.join(desktop, "dist") + path.sep)) {
    throw new Error("Development-tools output escaped its generated directory.");
  }
  remove(app, { recursive: true, force: true });
  mkdir(directory, { recursive: true });
  run("/usr/bin/osacompile", ["-x", "-o", app, path.join(__dirname, "setup.applescript")], {
    stdio: "inherit",
  });
  const plist = path.join(app, "Contents", "Info.plist");
  run(
    "/usr/bin/plutil",
    ["-replace", "CFBundleIdentifier", "-string", "net.lyrestudio.development-tools", plist],
    {
      stdio: "inherit",
    },
  );
  copy(
    path.join(desktop, "assets", "icon.icns"),
    path.join(app, "Contents", "Resources", "applet.icns"),
  );
  if (!exists(path.join(app, "Contents", "MacOS", "applet"))) {
    throw new Error("The macOS development-tools app was not built.");
  }
  return app;
}

function configureMacDevelopmentToolsDmg(context) {
  if (context.electronPlatformName !== "darwin") return;
  const filename = context.packager?.appInfo?.productFilename;
  if (!filename || path.basename(filename) !== filename) {
    throw new Error("Development-tools DMG requires a valid product filename.");
  }
  const app = path.join(context.appOutDir, `${filename}.app`);
  const helper = path.join(app, "Contents", "Resources", "development-tools", APP_NAME);
  if (!existsSync(path.join(helper, "Contents", "MacOS", "applet"))) {
    throw new Error("Packaged macOS development-tools app is missing.");
  }
  // The helper lives inside the main app so Electron's recursive signing and
  // app notarization include it. DMG assembly later copies those signed bytes.
  const dmg = context.packager.config.dmg;
  if (!dmg) throw new Error("Development-tools DMG configuration is missing.");
  // DmgTarget captures this options object before afterPack. Mutate its contents
  // in place; replacing config.dmg would silently leave the target unchanged.
  dmg.contents = [
    ...(dmg.contents ?? []).filter((entry) => entry.name !== APP_NAME),
    { x: 270, y: 340, type: "file", path: helper, name: APP_NAME },
  ];
}

module.exports = { APP_NAME, buildMacDevelopmentTools, configureMacDevelopmentToolsDmg };
