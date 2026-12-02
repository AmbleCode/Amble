const { open } = require("node:fs/promises");
const { setTimeout: delay } = require("node:timers/promises");
const { performance } = require("node:perf_hooks");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const routedPackagers = new WeakMap();

// Windows can retain an image lock briefly after the packaged smoke exits.
// Probe write access without truncating or writing any executable bytes before
// electron-builder applies the existing fuse configuration.
async function waitForWindowsExecutableRelease(
  executable,
  {
    openFile = open,
    sleep = delay,
    now = () => performance.now(),
    timeoutMs = 10_000,
    pollMs = 100,
  } = {},
) {
  const started = now();
  let attempts = 0;
  for (;;) {
    attempts += 1;
    let handle;
    try {
      handle = await openFile(executable, "r+");
    } catch (error) {
      if (!["EBUSY", "EPERM", "EACCES"].includes(error?.code)) throw error;
      const remaining = timeoutMs - (now() - started);
      if (remaining <= 0) {
        const failure = new Error("WINDOWS_PACKAGED_EXECUTABLE_BUSY");
        failure.code = "WINDOWS_PACKAGED_EXECUTABLE_BUSY";
        throw failure;
      }
      await sleep(Math.min(pollMs, remaining));
      continue;
    }
    await handle.close();
    return { attempts, waitedMs: now() - started };
  }
}

function executableFingerprint(executable) {
  const stat = fs.lstatSync(executable);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
    throw new Error("WINDOWS_PACKAGED_EXECUTABLE_INVALID");
  const digest = createHash("sha256");
  const buffer = Buffer.alloc(64 * 1024);
  const descriptor = fs.openSync(executable, "r");
  try {
    for (;;) {
      const count = fs.readSync(descriptor, buffer, 0, buffer.length, null);
      if (!count) break;
      digest.update(buffer.subarray(0, count));
    }
  } finally {
    fs.closeSync(descriptor);
  }
  return digest.digest("hex");
}

function isExecutableOpenLock(error, executable, resourceEdit) {
  const lockCode = ["EBUSY", "EPERM", "EACCES"].includes(error?.code);
  const exactFile = typeof error?.path === "string" && path.resolve(error.path) === executable;
  if (!lockCode || error.syscall !== "open" || !exactFile) return false;
  if (!resourceEdit) return true;
  // The pinned handler edits resources before signIf. Fail closed when a stack
  // cannot prove this is that pre-sign operation; never retry an uncertain signer.
  return /\bat (?:async )?editWindowsResources \([^\r\n)]*[\\/]app-builder-lib[\\/](?:src|out)[\\/]util[\\/]resEdit\.(?:js|ts):\d+:\d+\)/.test(
    error.stack || "",
  );
}

async function retryExecutableWrite({ executable, operation, resourceEdit, options }) {
  const {
    fingerprint = executableFingerprint,
    sleep = delay,
    now = () => performance.now(),
    timeoutMs = 10_000,
    pollMs = 100,
  } = options;
  const started = now();
  let previousError;
  const original = fingerprint(executable);
  for (;;) {
    if (previousError) {
      if (now() - started >= timeoutMs) throw executableWriteBusy(previousError);
      if (fingerprint(executable) !== original) throw previousError;
    }
    try {
      return await operation();
    } catch (error) {
      if (!isExecutableOpenLock(error, executable, resourceEdit)) throw error;
      if (fingerprint(executable) !== original) throw error;
      const remaining = timeoutMs - (now() - started);
      if (remaining <= 0) throw executableWriteBusy(error);
      previousError = error;
      await sleep(Math.min(pollMs, remaining));
    }
  }
}

function executableWriteBusy(cause) {
  const failure = new Error("WINDOWS_PACKAGED_EXECUTABLE_WRITE_BUSY", { cause });
  failure.code = "WINDOWS_PACKAGED_EXECUTABLE_WRITE_BUSY";
  return failure;
}

function routeWindowsExecutableWrites({ packager, executable, options = {} }) {
  executable = path.resolve(executable);
  if (routedPackagers.has(packager)) {
    if (routedPackagers.get(packager) !== executable)
      throw new Error("WINDOWS_PACKAGED_EXECUTABLE_ROUTING_INVALID");
    return;
  }
  if (
    typeof packager?.addElectronFuses !== "function" ||
    typeof packager.signAndEditResources !== "function"
  )
    throw new Error("WINDOWS_PACKAGED_EXECUTABLE_ROUTING_INVALID");
  const fuses = packager.addElectronFuses;
  const resources = packager.signAndEditResources;
  packager.addElectronFuses = function addElectronFuses(...args) {
    const context = args[0];
    if (context.electronPlatformName !== "win32") return fuses.apply(this, args);
    const target = path.resolve(context.appOutDir, `${this.appInfo.productFilename}.exe`);
    if (target !== executable) return fuses.apply(this, args);
    return retryExecutableWrite({
      executable,
      operation: () => fuses.apply(this, args),
      resourceEdit: false,
      options,
    });
  };
  packager.signAndEditResources = function signAndEditResources(...args) {
    if (path.resolve(args[0]) !== executable) return resources.apply(this, args);
    return retryExecutableWrite({
      executable,
      operation: () => resources.apply(this, args),
      resourceEdit: true,
      options,
    });
  };
  routedPackagers.set(packager, executable);
}

module.exports = { waitForWindowsExecutableRelease, routeWindowsExecutableWrites };
