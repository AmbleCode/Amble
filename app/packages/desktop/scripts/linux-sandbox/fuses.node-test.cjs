const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { installLinuxLauncher, routeLinuxFusesToBinary } = require("./index.js");

function fixture(t) {
  const appOutDir = fs.mkdtempSync(path.join(os.tmpdir(), "amble-linux-fuses-"));
  t.after(() => fs.rmSync(appOutDir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(appOutDir, "amble-desktop"), "synthetic Electron bytes");
  installLinuxLauncher(appOutDir);
  return appOutDir;
}

test("the earlier launcher and binary paths still lead to the new ones", (t) => {
  const appOutDir = fixture(t);
  assert.equal(fs.readlinkSync(path.join(appOutDir, "lyre")), "amble-desktop");
  assert.equal(fs.readlinkSync(path.join(appOutDir, "lyre.bin")), "amble-desktop.bin");
});

test("Linux builder handler targets preserved binary with exact fuse config and launcher identity", async (t) => {
  const appOutDir = fixture(t);
  const seen = [];
  class LinuxPackager {
    get executableName() {
      return "amble-desktop";
    }
    async addElectronFuses(context, fuses) {
      assert.ok(this instanceof LinuxPackager);
      seen.push({ name: this.executableName, context, fuses });
      return 1;
    }
  }
  const packager = new LinuxPackager();
  const config = { version: "1", 0: true, 3: false, 5: true, 7: false };
  const context = { appOutDir, electronPlatformName: "linux", packager };
  routeLinuxFusesToBinary(packager);
  const handler = packager.addElectronFuses;
  routeLinuxFusesToBinary(packager);
  assert.equal(packager.addElectronFuses, handler);
  assert.equal(await packager.addElectronFuses(context, config), 1);
  assert.deepEqual(seen, [{ name: "amble-desktop.bin", context, fuses: config }]);
  assert.equal(seen[0].fuses, config);
  assert.equal(seen[0].context, context);
  assert.equal(packager.executableName, "amble-desktop");
  assert.equal(
    fs.readFileSync(path.join(appOutDir, "amble-desktop.bin"), "utf8"),
    "synthetic Electron bytes",
  );
  assert.deepEqual(
    fs.readFileSync(path.join(appOutDir, "amble-desktop")),
    fs.readFileSync(path.join(__dirname, "launcher.sh")),
  );
});

test("non-Linux fuse handling preserves original receiver and failures", async (t) => {
  const packager = {
    executableName: "amble-desktop",
    async addElectronFuses(context, config) {
      assert.equal(this, packager);
      assert.equal(context.electronPlatformName, "win32");
      assert.equal(config.version, "1");
      throw new Error("original fuse failure");
    },
  };
  routeLinuxFusesToBinary(packager);
  await assert.rejects(
    packager.addElectronFuses(
      { appOutDir: fixture(t), electronPlatformName: "win32" },
      { version: "1" },
    ),
    /original fuse failure/,
  );
});

test("Linux routing denies changed packager shape and nonordinary binary", async (t) => {
  assert.throws(
    () => routeLinuxFusesToBinary({ executableName: "other", addElectronFuses() {} }),
    /LINUX_ELECTRON_FUSE_ROUTING_INVALID/,
  );
  const appOutDir = fixture(t);
  const packager = {
    executableName: "amble-desktop",
    addElectronFuses() {
      assert.fail("must not call original");
    },
  };
  routeLinuxFusesToBinary(packager);
  fs.unlinkSync(path.join(appOutDir, "amble-desktop.bin"));
  fs.mkdirSync(path.join(appOutDir, "amble-desktop.bin"));
  await assert.rejects(
    packager.addElectronFuses({ appOutDir, electronPlatformName: "linux" }, {}),
    /LINUX_ELECTRON_FUSE_BINARY_INVALID/,
  );
});

test("Linux routing propagates a failed fuse operation", async (t) => {
  const packager = {
    executableName: "amble-desktop",
    addElectronFuses() {
      throw new Error("fuse configuration rejected");
    },
  };
  routeLinuxFusesToBinary(packager);
  await assert.rejects(
    packager.addElectronFuses({ appOutDir: fixture(t), electronPlatformName: "linux" }, {}),
    /fuse configuration rejected/,
  );
});
