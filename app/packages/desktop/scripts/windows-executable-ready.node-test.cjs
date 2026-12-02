const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const {
  waitForWindowsExecutableRelease,
  routeWindowsExecutableWrites,
} = require("./windows-executable-ready.cjs");

test("waits for transient Windows locks, then closes the non-truncating probe", async () => {
  let tick = 0;
  let attempts = 0;
  let closes = 0;
  const result = await waitForWindowsExecutableRelease("fixture.exe", {
    now: () => tick,
    sleep: async (ms) => {
      tick += ms;
    },
    openFile: async (file, flags) => {
      assert.equal(file, "fixture.exe");
      assert.equal(flags, "r+");
      if (++attempts < 3) throw Object.assign(new Error("locked"), { code: "EBUSY" });
      return {
        close: async () => {
          closes += 1;
        },
      };
    },
  });
  assert.deepEqual(result, { attempts: 3, waitedMs: 200 });
  assert.equal(closes, 1);
});

test("persistent lock denies at the deadline without admitting packaging", async () => {
  let tick = 0;
  let attempts = 0;
  await assert.rejects(
    waitForWindowsExecutableRelease("fixture.exe", {
      now: () => tick,
      timeoutMs: 250,
      sleep: async (ms) => {
        tick += ms;
      },
      openFile: async () => {
        attempts += 1;
        throw Object.assign(new Error("private fixture path"), { code: "EPERM" });
      },
    }),
    { code: "WINDOWS_PACKAGED_EXECUTABLE_BUSY", message: "WINDOWS_PACKAGED_EXECUTABLE_BUSY" },
  );
  assert.equal(tick, 250);
  assert.equal(attempts, 4);
});

test("unexpected filesystem errors fail immediately", async () => {
  const failure = Object.assign(new Error("fixture I/O error"), { code: "EIO" });
  await assert.rejects(
    waitForWindowsExecutableRelease("fixture.exe", {
      openFile: async () => {
        throw failure;
      },
      sleep: async () => {
        assert.fail("unexpected errors must not retry");
      },
    }),
    (error) => error === failure,
  );
});

test("a probe close failure remains a packaging failure", async () => {
  const failure = new Error("close failure");
  await assert.rejects(
    waitForWindowsExecutableRelease("fixture.exe", {
      openFile: async () => ({
        close: async () => {
          throw failure;
        },
      }),
    }),
    (error) => error === failure,
  );
});

test(
  "actual Windows image lock denies until the owned process exits, preserving bytes",
  {
    skip: process.platform !== "win32",
  },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "amble-windows-exe-ready-"));
    const executable = path.join(directory, "probe.exe");
    fs.copyFileSync(process.execPath, executable);
    const original = fs.readFileSync(executable);
    const child = spawn(
      executable,
      ["-e", "process.stdout.write('ready');setTimeout(()=>{},30000)"],
      {
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const exited = once(child, "exit");
    try {
      await Promise.race([
        once(child.stdout, "data"),
        once(child, "error"),
        exited.then(() => {
          throw new Error("Owned probe exited before readiness");
        }),
      ]);
      await assert.rejects(
        waitForWindowsExecutableRelease(executable, {
          timeoutMs: 100,
          pollMs: 25,
        }),
        { code: "WINDOWS_PACKAGED_EXECUTABLE_BUSY" },
      );
      child.kill();
      await exited;
      await waitForWindowsExecutableRelease(executable);
      assert.deepEqual(fs.readFileSync(executable), original);
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await exited;
      const base = path.resolve(os.tmpdir()) + path.sep;
      assert.ok(path.resolve(directory).startsWith(base));
      fs.rmSync(directory, { recursive: true, force: true });
    }
  },
);

function routingFixture() {
  const executable = path.resolve("fixture", "Amble.exe");
  const context = { electronPlatformName: "win32", appOutDir: path.dirname(executable) };
  const calls = [];
  let tick = 0;
  const packager = {
    appInfo: { productFilename: "Amble" },
    async addElectronFuses(...args) {
      calls.push({ owner: "fuses", receiver: this, args });
      return "fuses-result";
    },
    async signAndEditResources(...args) {
      calls.push({ owner: "resources", receiver: this, args });
      return "resources-result";
    },
  };
  const options = {
    fingerprint: () => "unchanged",
    now: () => tick,
    sleep: async (ms) => {
      tick += ms;
    },
    timeoutMs: 250,
    pollMs: 100,
  };
  const lock = (resource = false, extra = {}) => {
    const error = Object.assign(new Error("fixture lock"), {
      code: "EBUSY",
      syscall: "open",
      path: executable,
      ...extra,
    });
    if (resource)
      error.stack +=
        "\n    at editWindowsResources (C:/fixture/node_modules/app-builder-lib/out/util/resEdit.js:50:3)";
    return error;
  };
  return { executable, context, packager, options, calls, lock, tick: () => tick };
}

test("write routing preserves original receivers, arguments, results and repeated installation", async () => {
  const f = routingFixture(),
    config = { 0: true };
  routeWindowsExecutableWrites({
    packager: f.packager,
    executable: f.executable,
    options: f.options,
  });
  const routed = f.packager.addElectronFuses;
  routeWindowsExecutableWrites({
    packager: f.packager,
    executable: f.executable,
    options: f.options,
  });
  assert.equal(f.packager.addElectronFuses, routed);
  assert.equal(await f.packager.addElectronFuses(f.context, config), "fuses-result");
  const args = [f.executable, 1, "output", "internal", "asInvoker"];
  assert.equal(await f.packager.signAndEditResources(...args), "resources-result");
  assert.equal(f.calls[0].receiver, f.packager);
  assert.equal(f.calls[0].args[0], f.context);
  assert.equal(f.calls[0].args[1], config);
  assert.deepEqual(f.calls[1].args, args);
  assert.equal(f.calls[1].receiver, f.packager);
  assert.throws(
    () =>
      routeWindowsExecutableWrites({ packager: f.packager, executable: f.executable + ".other" }),
    /ROUTING_INVALID/,
  );
});

test("actual fuse and pre-sign resource open failures retry only unchanged executable bytes", async () => {
  for (const resource of [false, true]) {
    const f = routingFixture();
    let attempts = 0;
    const method = resource ? "signAndEditResources" : "addElectronFuses";
    f.packager[method] = async function () {
      if (++attempts < 3) throw f.lock(resource);
      return this;
    };
    routeWindowsExecutableWrites({
      packager: f.packager,
      executable: f.executable,
      options: f.options,
    });
    const result = resource
      ? await f.packager.signAndEditResources(f.executable)
      : await f.packager.addElectronFuses(f.context, {});
    assert.equal(result, f.packager);
    assert.equal(attempts, 3);
    assert.equal(f.tick(), 200);
  }
});

test("persistent actual writes deny at the bounded deadline", async () => {
  const f = routingFixture();
  let attempts = 0;
  f.packager.addElectronFuses = async () => {
    attempts += 1;
    throw f.lock();
  };
  routeWindowsExecutableWrites({
    packager: f.packager,
    executable: f.executable,
    options: f.options,
  });
  await assert.rejects(f.packager.addElectronFuses(f.context, {}), {
    code: "WINDOWS_PACKAGED_EXECUTABLE_WRITE_BUSY",
  });
  assert.equal(f.tick(), 250);
  assert.equal(attempts, 3);
});

test("foreign paths, partial writes, unexpected errors and ambiguous signer failures never retry", async () => {
  for (const scenario of ["foreign", "partial", "unexpected", "signer", "cache"]) {
    const f = routingFixture();
    let attempts = 0,
      hashes = 0;
    const resource = scenario === "signer" || scenario === "cache";
    let extra = {};
    if (scenario === "foreign") extra = { path: f.executable + ".other" };
    if (scenario === "unexpected") extra = { code: "EIO" };
    const failure = f.lock(false, extra);
    if (scenario === "cache") failure.stack += "\n at BuildCacheManager.save (cache.js:1:1)";
    f.options.fingerprint = () =>
      scenario === "partial" && hashes++ > 0 ? "changed" : "unchanged";
    const method = resource ? "signAndEditResources" : "addElectronFuses";
    f.packager[method] = async () => {
      attempts += 1;
      throw failure;
    };
    routeWindowsExecutableWrites({
      packager: f.packager,
      executable: f.executable,
      options: f.options,
    });
    const invoke = resource
      ? f.packager.signAndEditResources(f.executable)
      : f.packager.addElectronFuses(f.context, {});
    await assert.rejects(invoke, (error) => error === failure);
    assert.equal(attempts, 1);
    assert.equal(f.tick(), 0);
  }
});

test("foreign packager targets keep their original behavior without retry", async () => {
  const f = routingFixture();
  let attempts = 0;
  const failure = f.lock();
  f.packager.addElectronFuses = async () => {
    attempts += 1;
    throw failure;
  };
  f.packager.signAndEditResources = f.packager.addElectronFuses;
  routeWindowsExecutableWrites({
    packager: f.packager,
    executable: f.executable,
    options: f.options,
  });
  await assert.rejects(
    f.packager.addElectronFuses({ electronPlatformName: "linux" }, {}),
    (error) => error === failure,
  );
  await assert.rejects(
    f.packager.signAndEditResources(f.executable + ".other"),
    (error) => error === failure,
  );
  assert.equal(attempts, 2);
  assert.equal(f.tick(), 0);
});

test(
  "pinned Windows handlers recover from real owned image locks before signing",
  {
    skip: process.platform !== "win32",
  },
  async () => {
    const { PlatformPackager, WinPackager } = require("app-builder-lib");
    const fuses = require("@electron/fuses");
    const { setTimeout: sleep } = require("node:timers/promises");
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "amble-windows-write-lock-"));
    const electron = path.join(path.dirname(require.resolve("electron/package.json")), "dist");
    const target = path.join(directory, "runtime");
    fs.cpSync(electron, target, { recursive: true, errorOnExist: true, force: false });
    const executable = path.join(target, "probe.exe");
    fs.renameSync(path.join(target, "electron.exe"), executable);
    let child;
    let exited;
    let signingCalls = 0;
    const failures = [];
    const packager = {
      appInfo: {
        productFilename: "probe",
        productName: "Fixture",
        shortVersion: "1.2.3",
        shortVersionWindows: "1.2.3",
      },
      config: { electronDist: target },
      platformSpecificBuildOptions: {},
      getIconPath: async () => null,
      signIf: async () => {
        signingCalls += 1;
      },
      async addElectronFuses(...args) {
        try {
          return await PlatformPackager.prototype.addElectronFuses.apply(this, args);
        } catch (error) {
          failures.push({
            operation: "fuses",
            code: error.code,
            syscall: error.syscall,
            file: error.path,
          });
          throw error;
        }
      },
      async signAndEditResources(...args) {
        try {
          return await WinPackager.prototype.signAndEditResources.apply(this, args);
        } catch (error) {
          assert.equal(signingCalls, 0, "A pre-sign lock must not have reached the signer");
          failures.push({
            operation: "resources",
            code: error.code,
            syscall: error.syscall,
            file: error.path,
          });
          throw error;
        }
      },
    };
    async function startOwnedImage() {
      child = spawn(
        executable,
        ["-e", "process.stdout.write('fixture-ready');setTimeout(()=>{},30000)"],
        {
          windowsHide: true,
          stdio: ["ignore", "pipe", "pipe"],
          env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", NODE_OPTIONS: "" },
        },
      );
      exited = once(child, "exit");
      await Promise.race([
        once(child.stdout, "data"),
        once(child, "error"),
        exited.then(() => {
          throw new Error("Owned image exited before readiness");
        }),
      ]);
    }
    routeWindowsExecutableWrites({
      packager,
      executable,
      options: {
        pollMs: 25,
        async sleep(ms) {
          if (child.exitCode === null && child.signalCode === null) {
            child.kill();
            await exited;
          }
          await sleep(ms);
        },
      },
    });
    try {
      await startOwnedImage();
      await packager.addElectronFuses(
        { electronPlatformName: "win32", appOutDir: target },
        {
          version: fuses.FuseVersion.V1,
          [fuses.FuseV1Options.RunAsNode]: true,
          [fuses.FuseV1Options.EnableNodeCliInspectArguments]: false,
          [fuses.FuseV1Options.OnlyLoadAppFromAsar]: true,
          [fuses.FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
        },
      );
      assert.ok(
        failures.some(
          (error) =>
            error.operation === "fuses" && error.syscall === "open" && error.file === executable,
        ),
      );
      const before = await fuses.getCurrentFuseWire(executable);
      assert.equal(before[fuses.FuseV1Options.OnlyLoadAppFromAsar], 49);
      await startOwnedImage();
      await packager.signAndEditResources(executable, 1, directory, "fixture", "asInvoker");
      assert.ok(
        failures.some(
          (error) =>
            error.operation === "resources" &&
            error.syscall === "open" &&
            error.file === executable,
        ),
      );
      assert.equal(signingCalls, 1);
      assert.deepEqual(
        await fuses.getCurrentFuseWire(executable),
        before,
        "Resource editing must preserve actual configured fuses",
      );
    } finally {
      if (child && child.exitCode === null && child.signalCode === null) child.kill();
      if (exited) await exited;
      assert.equal(path.dirname(fs.realpathSync(directory)), fs.realpathSync(os.tmpdir()));
      fs.rmSync(directory, { recursive: true, force: true });
    }
  },
);
