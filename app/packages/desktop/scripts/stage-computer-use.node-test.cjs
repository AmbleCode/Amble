const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { verifyComputerUsePayload } = require("./after-pack.js");
const {
  packageSourcePath,
  stageComputerUse,
  stagedDestinationPath,
} = require("./stage-computer-use.cjs");

function tempResources() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "amble-ocu-verify-"));
}

test("maps each target to the published package layout and a flat staged copy", () => {
  assert.equal(
    packageSourcePath("win32", "x64"),
    path.join("dist", "windows", "amd64", "open-computer-use.exe"),
  );
  assert.equal(
    packageSourcePath("win32", "arm64"),
    path.join("dist", "windows", "arm64", "open-computer-use.exe"),
  );
  assert.equal(
    packageSourcePath("linux", "x64"),
    path.join("dist", "linux", "amd64", "open-computer-use"),
  );
  assert.equal(
    packageSourcePath("linux", "arm64"),
    path.join("dist", "linux", "arm64", "open-computer-use"),
  );
  assert.equal(packageSourcePath("darwin", "arm64"), path.join("dist", "Open Computer Use.app"));
  assert.equal(stagedDestinationPath("win32"), "open-computer-use.exe");
  assert.equal(stagedDestinationPath("linux"), "open-computer-use");
  assert.equal(stagedDestinationPath("darwin"), "Open Computer Use.app");
});

test("refuses a target Open Computer Use does not publish, before any network use", async () => {
  await assert.rejects(
    () =>
      stageComputerUse({ platform: "win32", arch: "ia32", outDir: path.join(os.tmpdir(), "x") }),
    /no win32\/ia32 runtime/,
  );
  await assert.rejects(
    () =>
      stageComputerUse({ platform: "freebsd", arch: "x64", outDir: path.join(os.tmpdir(), "x") }),
    /no freebsd runtime/,
  );
});

test("packaged verification accepts a staged helper and rejects each missing part", () => {
  const platform = process.platform === "win32" ? "win32" : "linux";
  const resources = tempResources();
  try {
    const directory = path.join(resources, "computer-use");
    fs.mkdirSync(directory, { recursive: true });
    const name = platform === "win32" ? "open-computer-use.exe" : "open-computer-use";
    const binary = path.join(directory, name);
    fs.writeFileSync(binary, Buffer.alloc(1_100_000));
    fs.chmodSync(binary, 0o755);
    fs.writeFileSync(
      path.join(directory, "version.json"),
      JSON.stringify({ version: "1.1.3", platform }),
    );

    assert.equal(verifyComputerUsePayload(resources, platform).version, "1.1.3");

    fs.writeFileSync(
      path.join(directory, "version.json"),
      JSON.stringify({ version: "1.1.3", platform: platform === "win32" ? "linux" : "win32" }),
    );
    assert.throws(() => verifyComputerUsePayload(resources, platform), /targets/);

    fs.rmSync(path.join(directory, "version.json"));
    assert.throws(() => verifyComputerUsePayload(resources, platform), /manifest/);

    fs.writeFileSync(
      path.join(directory, "version.json"),
      JSON.stringify({ version: "1.1.3", platform }),
    );
    fs.writeFileSync(binary, Buffer.alloc(10));
    assert.throws(() => verifyComputerUsePayload(resources, platform), /truncated/);
  } finally {
    fs.rmSync(resources, { recursive: true, force: true });
  }
});

const MAC_HELPER_PATHS = {
  main: path.join("Open Computer Use.app", "Contents", "MacOS", "OpenComputerUse"),
  guardian: path.join(
    "Open Computer Use.app",
    "Contents",
    "Resources",
    "LockedUse",
    "OCU Guardian.app",
    "Contents",
    "MacOS",
    "OCUGuardian",
  ),
  lockAuth: path.join(
    "Open Computer Use.app",
    "Contents",
    "Resources",
    "LockedUse",
    "OCULockAuth.bundle",
    "Contents",
    "MacOS",
    "OCULockAuth",
  ),
  lockInstaller: path.join(
    "Open Computer Use.app",
    "Contents",
    "Resources",
    "LockedUse",
    "OCULockInstaller",
  ),
  lockService: path.join(
    "Open Computer Use.app",
    "Contents",
    "Resources",
    "LockedUse",
    "OCULockService",
  ),
};

function makeDarwinPayload(resources) {
  const directory = path.join(resources, "computer-use");
  for (const relative of Object.values(MAC_HELPER_PATHS)) {
    const file = path.join(directory, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.alloc(70_000));
  }
  for (const relative of [
    path.join("Open Computer Use.app", "Contents", "Info.plist"),
    path.join(
      "Open Computer Use.app",
      "Contents",
      "Resources",
      "LockedUse",
      "OCU Guardian.app",
      "Contents",
      "Info.plist",
    ),
    path.join(
      "Open Computer Use.app",
      "Contents",
      "Resources",
      "LockedUse",
      "OCULockAuth.bundle",
      "Contents",
      "Info.plist",
    ),
  ]) {
    const file = path.join(directory, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "<plist/>\n");
  }
  fs.writeFileSync(
    path.join(directory, "version.json"),
    JSON.stringify({ version: "1.1.3", platform: "darwin" }),
  );
  return directory;
}

test("darwin verification covers the nested .app and LockedUse Mach-O helpers", () => {
  const resources = tempResources();
  try {
    const directory = makeDarwinPayload(resources);
    const result = verifyComputerUsePayload(resources, "darwin");
    assert.equal(result.version, "1.1.3");
    assert.equal(path.basename(result.binary), "OpenComputerUse");

    // Each nested executable is signed separately by osx-sign; a staging loss
    // must fail here instead of producing a partial signature.
    fs.rmSync(path.join(directory, MAC_HELPER_PATHS.guardian));
    assert.throws(() => verifyComputerUsePayload(resources, "darwin"), /missing its helper/);
  } finally {
    fs.rmSync(resources, { recursive: true, force: true });
  }
});

test("darwin verification rejects a truncated or non-file nested helper", () => {
  const resources = tempResources();
  try {
    const directory = makeDarwinPayload(resources);
    fs.writeFileSync(path.join(directory, MAC_HELPER_PATHS.lockInstaller), Buffer.alloc(10));
    assert.throws(() => verifyComputerUsePayload(resources, "darwin"), /truncated/);

    const lockAuth = path.join(directory, MAC_HELPER_PATHS.lockAuth);
    fs.rmSync(lockAuth);
    fs.mkdirSync(lockAuth);
    assert.throws(() => verifyComputerUsePayload(resources, "darwin"), /not a regular file/);
  } finally {
    fs.rmSync(resources, { recursive: true, force: true });
  }
});

test("darwin verification requires the nested bundle Info.plist files", () => {
  const resources = tempResources();
  try {
    const directory = makeDarwinPayload(resources);
    fs.rmSync(
      path.join(
        directory,
        "Open Computer Use.app",
        "Contents",
        "Resources",
        "LockedUse",
        "OCULockAuth.bundle",
        "Contents",
        "Info.plist",
      ),
    );
    assert.throws(() => verifyComputerUsePayload(resources, "darwin"), /missing/);
  } finally {
    fs.rmSync(resources, { recursive: true, force: true });
  }
});
