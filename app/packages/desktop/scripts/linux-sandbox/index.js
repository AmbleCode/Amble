// Modified by Amble Contributors. See app/MODIFICATIONS.md.
const fs = require("node:fs");
const path = require("node:path");
// linux.executableName in electron-builder.yml (ADR-0092).
const LINUX_EXECUTABLE = "amble-desktop";
// COMPAT(ambleLinuxName): autostart entries and scripts made by earlier releases name these paths.
const PREVIOUS_EXECUTABLE = "lyre";
const routedPackagers = new WeakSet();

// electron-builder applies fuses after afterPack. Route its unchanged fuse handler
// to the preserved Electron binary, rather than the newly installed shell launcher.
exports.routeLinuxFusesToBinary = function routeLinuxFusesToBinary(packager) {
  if (routedPackagers.has(packager)) return;
  if (
    typeof packager?.addElectronFuses !== "function" ||
    packager.executableName !== LINUX_EXECUTABLE
  )
    throw new Error("LINUX_ELECTRON_FUSE_ROUTING_INVALID");
  const original = packager.addElectronFuses;
  packager.addElectronFuses = async function addElectronFuses(context, fuses) {
    if (context.electronPlatformName !== "linux") return original.call(this, context, fuses);
    const binary = path.join(context.appOutDir, `${LINUX_EXECUTABLE}.bin`);
    const stat = fs.lstatSync(binary);
    if (!stat.isFile() || stat.isSymbolicLink())
      throw new Error("LINUX_ELECTRON_FUSE_BINARY_INVALID");
    // Preserve the LinuxPackager prototype and handler; only its local path lookup
    // changes. The real packager keeps the launcher identity for every target.
    const binaryPackager = Object.create(this);
    Object.defineProperty(binaryPackager, "executableName", { value: `${LINUX_EXECUTABLE}.bin` });
    return original.call(binaryPackager, context, fuses);
  };
  routedPackagers.add(packager);
};

// Keep one pre-Chromium entrypoint for AppRun, desktop entries, updates, and tarballs.
exports.installLinuxLauncher = function installLinuxLauncher(appOutDir) {
  const launcher = path.join(appOutDir, LINUX_EXECUTABLE);
  if (!fs.existsSync(`${launcher}.bin`)) {
    fs.renameSync(launcher, `${launcher}.bin`);
  }
  fs.copyFileSync(path.join(__dirname, "launcher.sh"), launcher);
  fs.chmodSync(launcher, 0o755);
  // The binary too: an update restarts the running app by the path it was started from.
  for (const suffix of ["", ".bin"]) {
    const previous = path.join(appOutDir, `${PREVIOUS_EXECUTABLE}${suffix}`);
    fs.rmSync(previous, { force: true });
    fs.symlinkSync(`${LINUX_EXECUTABLE}${suffix}`, previous);
  }
};
