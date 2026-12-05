const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { EventEmitter } = require("node:events");
const {
  buildWindowsVirtualDisplay,
  validateInputs,
  stampInf,
  decodeInf,
  encodeInf,
  hash,
  machines,
} = require("./build-windows-virtual-display.cjs");
const {
  verifyLayout,
  verifyWindowsVirtualDisplayPackage,
  payloadFiles,
} = require("./verify-windows-virtual-display-package.cjs");
const {
  normalized,
  createdTarget,
  verifyAcceptanceTool,
  acceptWindowsVirtualDisplay,
} = require("./accept-windows-virtual-display.cjs");

function options(arch = "x64") {
  return {
    arch,
    version: "0.1.7.1",
    date: "10/05/2026",
    sdk: "10.0.26100.0",
    output: path.resolve("fixture-output"),
    msbuild: path.resolve("MSBuild.exe"),
    wdkTools: path.resolve("wdk-tools"),
    compiler: path.resolve("cl.exe"),
  };
}

test("fixed release inputs reject unsupported architecture, invalid date/version and implicit tools", () => {
  for (const change of [
    { arch: "ia32" },
    { date: "02/30/2026" },
    { version: "0.1.7" },
    { version: "0.1.7.65536" },
    { sdk: "latest" },
    { compiler: "cl.exe" },
  ])
    assert.throws(() => validateInputs({ ...options(), ...change }), /WINDOWS_VDISPLAY_/);
});

test("both architectures stamp a copy with caller-selected date, not machine time", () => {
  const source = path.resolve(
    __dirname,
    "../src/features/remote-desktop/stream-relay/virtual-display/windows-driver-source/RustDeskIddDriver/RustDeskIddDriver.inf",
  );
  const original = fs.readFileSync(source);
  assert.equal(hash(source), "8f7ec63c0e859f05649b01b3bfebe3d4d596b66898df6fa5f64477d476d0622c");
  assert.equal(original.length, 3818);
  assert.deepEqual(original.subarray(0, 2), Buffer.from([0xff, 0xfe]));
  const template = decodeInf(original);
  for (const arch of ["x64", "arm64"]) {
    const result = stampInf(template, options(arch));
    assert.match(result, /^DriverVer=10\/05\/2026,0\.1\.7\.1\s*$/m);
    assert(result.includes(arch === "x64" ? "NTamd64.10.0...22000" : "NTarm64.10.0...22000"));
    assert(result.includes("UmdfLibraryVersion=2.25.0"));
    assert(!result.includes("$ARCH$"));
    assert(!result.includes("$UMDFVERSION$"));
  }
  assert.deepEqual(fs.readFileSync(source), original);
});

test("INF stamping preserves LF/CRLF and rejects missing or duplicate version directives", () => {
  const source = path.resolve(
    __dirname,
    "../src/features/remote-desktop/stream-relay/virtual-display/windows-driver-source/RustDeskIddDriver/RustDeskIddDriver.inf",
  );
  const template = decodeInf(fs.readFileSync(source)).replaceAll("\r\n", "\n");
  for (const newline of ["\n", "\r\n"]) {
    const input = template.replaceAll("\n", newline);
    const result = stampInf(input, options());
    const expected = input
      .replace(/^DriverVer=[^\r\n]*/m, "DriverVer=10/05/2026,0.1.7.1")
      .replaceAll("$ARCH$", "amd64")
      .replaceAll("$UMDFVERSION$", "2.25.0");
    assert.equal(result, expected);
    assert.equal(decodeInf(encodeInf(result)), expected);
    assert(result.includes(`DriverVer=10/05/2026,0.1.7.1${newline}`));
    assert.throws(
      () => stampInf(input.replace(/^DriverVer=[^\r\n]*/m, "; absent"), options()),
      /INF_TEMPLATE/,
    );
    assert.throws(
      () => stampInf(input + `${newline}DriverVer=duplicate${newline}`, options()),
      /INF_TEMPLATE/,
    );
  }
});

test("INF decoder requires UTF-16LE BOM and rejects malformed or unsupported encodings", () => {
  const valid = Buffer.from([0xff, 0xfe, 0x41, 0x00]);
  assert.equal(decodeInf(valid), "A");
  assert.deepEqual(encodeInf("A"), valid);
  for (const bytes of [
    Buffer.alloc(0),
    Buffer.from("DriverVer=1", "utf8"),
    Buffer.from([0xef, 0xbb, 0xbf, 0x41]),
    Buffer.from([0xfe, 0xff, 0x00, 0x41]),
    Buffer.from([0xff, 0xfe, 0x41]),
    Buffer.from([0xff, 0xfe, 0x00, 0xd8]),
    Buffer.from([0xff, 0xfe, 0x00, 0xdc]),
    Buffer.from([0xff, 0xfe, 0x00, 0x00]),
    Buffer.from([0xff, 0xfe, 0xff, 0xfe]),
  ])
    assert.throws(() => decodeInf(bytes), /INF_ENCODING/);
  assert.throws(() => decodeInf("A"), /INF_ENCODING/);
  assert.throws(() => encodeInf("\ud800"), /INF_ENCODING/);
});

function ownScratch(t, prefix) {
  assert.match(prefix, /^amble-windows-[a-z-]+-$/);
  const temporaryRoot = fs.realpathSync(path.resolve(os.tmpdir()));
  const directory = fs.mkdtempSync(path.join(temporaryRoot, prefix));
  const ownedRoot = fs.realpathSync(directory);
  assert.equal(path.dirname(ownedRoot), temporaryRoot);
  assert(path.basename(ownedRoot).startsWith(prefix));
  t.after(() => {
    // Check the final computed absolute target before any recursive deletion.
    const target = path.resolve(directory);
    assert.equal(target, ownedRoot);
    assert.equal(path.dirname(target), temporaryRoot);
    assert(path.basename(target).startsWith(prefix));
    assert(!fs.lstatSync(target).isSymbolicLink());
    assert.equal(fs.realpathSync(target), ownedRoot);
    fs.rmSync(target, { recursive: true, force: true });
  });
  return ownedRoot;
}

function fixture(t) {
  const directory = ownScratch(t, "amble-windows-package-");
  for (const name of payloadFiles) fs.writeFileSync(path.join(directory, name), name);
  for (const name of [
    "AmbleVirtualIdd.dll",
    "amble-virtual-display.exe",
    "amble-virtual-display-setup.exe",
  ]) {
    const pe = Buffer.alloc(128);
    pe.writeUInt16LE(0x5a4d, 0);
    pe.writeUInt32LE(64, 60);
    pe.writeUInt32LE(0x4550, 64);
    pe.writeUInt16LE(machines.x64, 68);
    fs.writeFileSync(path.join(directory, name), pe);
  }
  const template = decodeInf(
    fs.readFileSync(
      path.resolve(
        __dirname,
        "../src/features/remote-desktop/stream-relay/virtual-display/windows-driver-source/RustDeskIddDriver/RustDeskIddDriver.inf",
      ),
    ),
  );
  fs.writeFileSync(
    path.join(directory, "AmbleVirtualIdd.inf"),
    encodeInf(stampInf(template, options())),
  );
  const expected = {
    schema: 1,
    stage: "reviewed-production-package",
    arch: "x64",
    version: "0.1.7.1",
    files: Object.fromEntries(payloadFiles.map((name) => [name, hash(path.join(directory, name))])),
  };
  return { directory, expected };
}

test("reviewed bytes, architecture and exact package layout are required before signature tools", (t) => {
  const { directory, expected } = fixture(t);
  verifyLayout(directory, expected);
  assert.throws(
    () => verifyLayout(directory, { ...expected, stage: "unsigned-source-build" }),
    /EXPECTED_MANIFEST/,
  );
  assert.throws(() => verifyLayout(directory, { ...expected, arch: "arm64" }), /WRONG_MACHINE/);
  fs.writeFileSync(path.join(directory, "AmbleVirtualIdd.dll"), "changed bytes");
  assert.throws(() => verifyLayout(directory, expected), /PACKAGE_BYTES/);
});

test(
  "reviewed INF bytes still require the package encoding contract before tools",
  { skip: process.platform !== "win32" },
  (t) => {
    const value = acceptanceFixture(t);
    const inf = path.join(value.directory, "AmbleVirtualIdd.inf");
    const text = decodeInf(fs.readFileSync(inf));
    fs.writeFileSync(inf, text, "utf8");
    value.expected.files["AmbleVirtualIdd.inf"] = hash(inf);
    let calls = 0;
    assert.throws(() => verifyWindowsVirtualDisplayPackage(value, () => calls++), /INF_ENCODING/);
    assert.equal(calls, 0);
  },
);

function quotedIncludesResolve(file, visited = new Set()) {
  const absolute = path.resolve(file);
  if (visited.has(absolute)) return;
  visited.add(absolute);
  assert(fs.statSync(absolute).isFile(), `missing staged include: ${absolute}`);
  for (const match of fs.readFileSync(absolute, "utf8").matchAll(/^\s*#include\s+"([^"]+)"/gm))
    quotedIncludesResolve(path.resolve(path.dirname(absolute), match[1]), visited);
}

function mockedBuild(t, arch, mutation) {
  const root = ownScratch(t, "amble-windows-build-");
  const toolRoot = path.join(root, "tools");
  fs.mkdirSync(toolRoot);
  const tools = ["MSBuild.exe", "cl.exe", "infverif.exe", "Inf2Cat.exe"];
  for (const name of tools) fs.writeFileSync(path.join(toolRoot, name), `fixture tool ${name}`);
  const buildOptions = {
    ...options(arch),
    output: path.join(root, "build"),
    msbuild: path.join(toolRoot, "MSBuild.exe"),
    compiler: path.join(toolRoot, "cl.exe"),
    wdkTools: toolRoot,
  };
  const stage = path.join(buildOptions.output, "source");
  const emitted = [];
  const pe = () => {
    const bytes = Buffer.alloc(128);
    bytes.writeUInt16LE(0x5a4d, 0);
    bytes.writeUInt32LE(64, 60);
    bytes.writeUInt32LE(0x4550, 64);
    bytes.writeUInt16LE(machines[arch], 68);
    return bytes;
  };
  const run = (command, args) => {
    // Validate helper and snapshot include graphs before emitting ANY fixture
    // binary, including the driver. Flattening the project directory breaks
    // this regression before a mock can create convincing package outputs.
    for (const entry of [
      "windows-helper.cpp",
      "windows-acceptance-snapshot.cpp",
      "windows-owner-access.cpp",
    ])
      quotedIncludesResolve(path.join(stage, entry));
    if (command === buildOptions.msbuild) {
      assert.equal(
        args[0],
        path.join(stage, "windows-driver-source/RustDeskIddDriver/RustDeskIddDriver.vcxproj"),
      );
      assert(fs.existsSync(path.join(stage, "windows-driver-source/README.md")));
      assert(fs.existsSync(path.join(stage, "windows-driver-source/RustDeskIddDriver/Public.h")));
      fs.writeFileSync(path.join(buildOptions.output, "bin/AmbleVirtualIdd.dll"), pe());
      // Simulate WDK's working-copy stamping. The final package must still use
      // the original bound INF template and explicitly selected release date.
      fs.appendFileSync(
        path.join(stage, "windows-driver-source/RustDeskIddDriver/RustDeskIddDriver.inf"),
        "\n; mock WDK stamp\n",
      );
    } else if (command === buildOptions.compiler) {
      const input = args.find((arg) => arg.endsWith(".cpp"));
      assert(input.startsWith(stage + path.sep));
      if (path.basename(input) === "windows-owner-access.cpp")
        assert(args.slice(args.indexOf("/link") + 1).includes("uuid.lib"));
      quotedIncludesResolve(input);
      const output = args.find((arg) => arg.startsWith("/Fe")).slice(3);
      fs.writeFileSync(output, pe());
      emitted.push(path.basename(output));
    } else if (path.basename(command) === "Inf2Cat.exe") {
      const payload = args.find((arg) => arg.startsWith("/driver:")).slice(8);
      fs.writeFileSync(path.join(payload, "AmbleVirtualIdd.cat"), "unsigned fixture catalog");
      if (mutation === "tool") fs.appendFileSync(buildOptions.compiler, "changed");
      if (mutation === "staged-source")
        fs.appendFileSync(path.join(stage, "windows-package-trust.h"), "\n// changed\n");
    } else {
      assert.equal(path.basename(command), "infverif.exe");
    }
  };
  return { buildOptions, stage, emitted, run };
}

for (const arch of ["x64", "arm64"]) {
  test(
    `${arch} mocked build preserves quoted include layout and binds compiled/copied inputs`,
    { skip: process.platform !== "win32" },
    (t) => {
      const value = mockedBuild(t, arch);
      const manifest = buildWindowsVirtualDisplay(value.buildOptions, value.run);
      assert.deepEqual(value.emitted, [
        "amble-virtual-display.exe",
        "amble-virtual-display-setup.exe",
        "amble-display-snapshot.exe",
      ]);
      assert.equal(manifest.stage, "unsigned-source-build");
      assert.equal(manifest.arch, arch);
      for (const [name, digest] of Object.entries(manifest.inputs)) {
        assert.equal(
          digest,
          hash(
            path.resolve(
              __dirname,
              "../src/features/remote-desktop/stream-relay/virtual-display",
              name,
            ),
          ),
        );
        if (!name.endsWith("RustDeskIddDriver.inf"))
          assert.equal(digest, hash(path.join(value.stage, name)));
      }
      assert.equal(
        manifest.files["driver-LICENSE.txt"],
        manifest.inputs["windows-driver-source/LICENSE"],
      );
      assert.equal(manifest.files["Chromium-LICENSE.txt"], manifest.inputs["Chromium-LICENSE.txt"]);
      assert.equal(
        manifest.files["superfasthash-BSD-3-Clause.txt"],
        manifest.notices["legal/licenses/superfasthash-BSD-3-Clause.txt"],
      );
      for (const [name, digest] of Object.entries(manifest.tools))
        assert.equal(digest, hash(path.join(value.buildOptions.wdkTools, name)));
      assert.equal(
        manifest.preparation.scriptSha256,
        hash(path.join(__dirname, "build-windows-virtual-display.cjs")),
      );
      assert.equal(
        manifest.preparation.reproPropsSha256,
        hash(path.join(value.buildOptions.output, "repro.props")),
      );
      assert.equal(
        manifest.acceptanceArtifacts["amble-display-snapshot.exe"],
        hash(path.join(value.buildOptions.output, "bin/amble-display-snapshot.exe")),
      );
      const packagedInfBytes = fs.readFileSync(
        path.join(value.buildOptions.output, "package/AmbleVirtualIdd.inf"),
      );
      assert.deepEqual(packagedInfBytes.subarray(0, 2), Buffer.from([0xff, 0xfe]));
      const packagedInf = decodeInf(packagedInfBytes);
      assert.match(packagedInf, /^DriverVer=10\/05\/2026,0\.1\.7\.1\s*$/m);
      assert(!packagedInf.includes("mock WDK stamp"));
      assert.notEqual(
        manifest.preparation.wdkWorkingInfSha256,
        manifest.inputs["windows-driver-source/RustDeskIddDriver/RustDeskIddDriver.inf"],
      );
    },
  );
}

for (const [mutation, code] of [
  ["tool", "TOOL_CHANGED"],
  ["staged-source", "SOURCE_CHANGED"],
]) {
  test(
    `mocked build rejects ${mutation} drift before emitting its manifest`,
    { skip: process.platform !== "win32" },
    (t) => {
      const value = mockedBuild(t, "x64", mutation);
      assert.throws(
        () => buildWindowsVirtualDisplay(value.buildOptions, value.run),
        new RegExp(code),
      );
      assert(!fs.existsSync(path.join(value.buildOptions.output, "unsigned-manifest.json")));
    },
  );
}

test(
  "generic Authenticode success cannot bypass the native Microsoft production policy",
  { skip: process.platform !== "win32" },
  (t) => {
    const value = acceptanceFixture(t);
    const calls = [];
    const verifier = value.verifier;
    assert.throws(
      () =>
        verifyWindowsVirtualDisplayPackage(value, (command, args) => {
          calls.push([command, ...args]);
          if (command === verifier) throw new Error("self-signed or foreign-root package denied");
        }),
      /package denied/,
    );
    assert.equal(calls.length, 6);
    assert.deepEqual(calls.at(-1), [verifier, "--verify-package", value.directory]);
  },
);

for (const failure of ["unbound", "altered", "wrong-architecture"]) {
  test(
    `standalone verification rejects ${failure} verifier before any tool execution`,
    { skip: process.platform !== "win32" },
    (t) => {
      const value = acceptanceFixture(t);
      const external = path.join(path.dirname(value.snapshot), "verifier.exe");
      fs.copyFileSync(value.verifier, external);
      value.verifier = external;
      if (failure === "wrong-architecture") {
        const bytes = fs.readFileSync(external);
        bytes.writeUInt16LE(machines.arm64, 68);
        fs.writeFileSync(external, bytes);
      } else fs.appendFileSync(external, failure);
      let calls = 0;
      assert.throws(
        () => verifyWindowsVirtualDisplayPackage(value, () => calls++),
        /VERIFIER_BINDING/,
      );
      assert.equal(calls, 0);
    },
  );
}

for (const changed of ["verifier", "signTool", "package"]) {
  test(
    `standalone verification refuses evidence after ${changed} drift`,
    { skip: process.platform !== "win32" },
    (t) => {
      const value = acceptanceFixture(t);
      const external = path.join(path.dirname(value.snapshot), "verifier.exe");
      fs.copyFileSync(value.verifier, external);
      value.verifier = external;
      assert.throws(
        () =>
          verifyWindowsVirtualDisplayPackage(value, (command) => {
            if (command === external)
              fs.appendFileSync(
                changed === "package"
                  ? path.join(value.directory, "AmbleVirtualIdd.inf")
                  : value[changed],
                "drift",
              );
          }),
        /TOOL_CHANGED|PACKAGE_BYTES/,
      );
    },
  );
}

test(
  "standalone verification receipt binds tools and keeps qualification false",
  { skip: process.platform !== "win32" },
  (t) => {
    const value = acceptanceFixture(t);
    const receipt = verifyWindowsVirtualDisplayPackage(value, () => {});
    assert.equal(
      receipt.verificationTools.verifier.sha256,
      value.expected.files["amble-virtual-display-setup.exe"],
    );
    assert.equal(receipt.verificationTools.verifier.arch, "x64");
    assert.equal(receipt.verificationTools.signTool.sha256, hash(value.signTool));
    assert.equal(receipt.productionQualified, false);
    assert.equal(receipt.installedAcceptance, false);
  },
);

const physical = { key: "1/0/1", screenId: "11", x: 0, y: 0, width: 1920, height: 1080 };
const virtual = { key: "2/0/1", screenId: "22", x: 1920, y: 0, width: 1280, height: 720 };
test("lifecycle acceptance rejects spoofed IDs, ambiguous mappings and physical layout changes", () => {
  assert.deepEqual(createdTarget([physical], [virtual, physical], "22", 1280, 720), virtual);
  assert.throws(() => createdTarget([physical], [physical, virtual], "11", 1280, 720), /IDENTITY/);
  assert.throws(
    () => createdTarget([physical], [{ ...physical, x: 1280 }, virtual], "22", 1280, 720),
    /PHYSICAL_LAYOUT/,
  );
  assert.throws(() => createdTarget([physical], [virtual], "22", 1280, 720), /PHYSICAL_LAYOUT/);
  assert.throws(
    () => normalized([physical, { ...virtual, screenId: physical.screenId }]),
    /SNAPSHOT/,
  );
  assert.throws(
    () => createdTarget([physical], [physical, { ...virtual, width: 2560 }], "22", 1280, 720),
    /PHYSICAL_LAYOUT/,
  );
});

function acceptanceFixture(t) {
  const value = fixture(t);
  const tools = ownScratch(t, "amble-windows-acceptance-");
  const snapshot = path.join(tools, "amble-display-snapshot.exe");
  const signTool = path.join(tools, "signtool.exe");
  fs.copyFileSync(path.join(value.directory, "AmbleVirtualIdd.dll"), snapshot);
  fs.writeFileSync(signTool, "mock signtool");
  return {
    ...value,
    execute: true,
    snapshot,
    signTool,
    verifier: path.join(value.directory, "amble-virtual-display-setup.exe"),
    installedHelper: path.join(value.directory, "amble-virtual-display.exe"),
    acceptanceTool: {
      schema: 1,
      stage: "reviewed-acceptance-tool",
      arch: "x64",
      file: "amble-display-snapshot.exe",
      sha256: hash(snapshot),
    },
  };
}

function mockedAcceptance(value, afterExecute = () => {}) {
  const state = { calls: [], spawns: 0, active: false };
  const operations = {
    execFileSync(command, args) {
      state.calls.push([command, ...args]);
      let result = "";
      if (command === value.snapshot && !args.length)
        result = JSON.stringify(state.active ? [physical, virtual] : [physical]);
      if (command === value.installedHelper && args[0] === "--probe") result = "supported\n";
      afterExecute(command, args, state);
      return result;
    },
    spawn(command) {
      assert.equal(command, value.installedHelper);
      state.spawns++;
      state.active = true;
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stdin = new EventEmitter();
      child.exitCode = null;
      child.signalCode = null;
      const retire = (crash) => {
        state.active = false;
        child.exitCode = crash ? null : 0;
        child.signalCode = crash ? "SIGKILL" : null;
        child.emit("exit", child.exitCode, child.signalCode);
      };
      child.stdin.end = () => retire(false);
      child.kill = () => {
        retire(true);
        return true;
      };
      setImmediate(() => child.stdout.emit("data", Buffer.from("display:22\n")));
      return child;
    },
  };
  return { state, operations };
}

test("snapshot tool binding requires review, exact bytes and the claimed PE architecture", (t) => {
  const value = acceptanceFixture(t);
  assert.deepEqual(verifyAcceptanceTool(value.snapshot, value.acceptanceTool, "x64"), {
    file: "amble-display-snapshot.exe",
    arch: "x64",
    sha256: hash(value.snapshot),
  });
  assert.throws(() => verifyAcceptanceTool(value.snapshot, undefined, "x64"), /TOOL_BINDING/);
  assert.throws(
    () =>
      verifyAcceptanceTool(
        value.snapshot,
        { ...value.acceptanceTool, stage: "unsigned-source-build" },
        "x64",
      ),
    /TOOL_BINDING/,
  );
  assert.throws(
    () => verifyAcceptanceTool(value.snapshot, { ...value.acceptanceTool, arch: "arm64" }, "arm64"),
    /TOOL_BYTES/,
  );
  fs.appendFileSync(value.snapshot, "altered");
  assert.throws(
    () => verifyAcceptanceTool(value.snapshot, value.acceptanceTool, "x64"),
    /TOOL_BYTES/,
  );
});

for (const failure of ["unbound", "altered", "wrong-architecture"]) {
  test(
    `mocked acceptance never executes an ${failure} snapshot or any other tool`,
    { skip: process.platform !== "win32" },
    async (t) => {
      const value = acceptanceFixture(t);
      if (failure === "unbound") delete value.acceptanceTool;
      if (failure === "altered") fs.appendFileSync(value.snapshot, "altered");
      if (failure === "wrong-architecture") {
        // Keep a valid x64 package/binding but make the hashed PE claim ARM64.
        const bytes = fs.readFileSync(value.snapshot);
        bytes.writeUInt16LE(machines.arm64, 68);
        fs.writeFileSync(value.snapshot, bytes);
        value.acceptanceTool.sha256 = hash(value.snapshot);
      }
      const mocked = mockedAcceptance(value);
      await assert.rejects(
        acceptWindowsVirtualDisplay(value, mocked.operations),
        /ACCEPTANCE_TOOL_/,
      );
      assert.deepEqual(mocked.state.calls, []);
      assert.equal(mocked.state.spawns, 0);
    },
  );
}

test(
  "snapshot changed by a verification callback is rejected before its first execution",
  { skip: process.platform !== "win32" },
  async (t) => {
    const value = acceptanceFixture(t);
    const mocked = mockedAcceptance(value, (command, args) => {
      if (command === value.verifier && args[0] === "--verify-package")
        fs.appendFileSync(value.snapshot, "changed before standard-user-check");
    });
    await assert.rejects(acceptWindowsVirtualDisplay(value, mocked.operations), /TOOL_BYTES/);
    assert(!mocked.state.calls.some(([command]) => command === value.snapshot));
    assert.equal(mocked.state.spawns, 0);
  },
);

test(
  "mocked lifecycle receipt binds the reviewed snapshot and remains unqualified",
  { skip: process.platform !== "win32" },
  async (t) => {
    const value = acceptanceFixture(t);
    const mocked = mockedAcceptance(value);
    const receipt = await acceptWindowsVirtualDisplay(value, mocked.operations);
    assert.equal(mocked.state.spawns, 2);
    assert.equal(mocked.state.active, false);
    assert.deepEqual(receipt.acceptanceTools.snapshot, {
      file: "amble-display-snapshot.exe",
      arch: "x64",
      sha256: value.acceptanceTool.sha256,
    });
    assert.equal(receipt.acceptanceTools.signTool.sha256, hash(value.signTool));
    assert.equal(receipt.productionQualified, false);
    assert.equal(receipt.captureInputReconnectRevocationCompatibility, "not-tested");
  },
);

for (const changed of ["snapshot", "package", "signTool", "installedHelper", "verifier"]) {
  test(
    `mocked lifecycle refuses a receipt when ${changed} bytes change during the final verification`,
    { skip: process.platform !== "win32" },
    async (t) => {
      const value = acceptanceFixture(t);
      const mocked = mockedAcceptance(value, (command, args, state) => {
        if (
          command === value.verifier &&
          args[0] === "--verify-installed-package" &&
          state.spawns === 2
        ) {
          const file =
            changed === "package"
              ? path.join(value.directory, "AmbleVirtualIdd.inf")
              : value[changed];
          fs.appendFileSync(file, "changed after lifecycle");
        }
      });
      await assert.rejects(
        acceptWindowsVirtualDisplay(value, mocked.operations),
        /ACCEPTANCE_TOOL_BYTES|PACKAGE_BYTES|ACCEPTANCE_INPUT_CHANGED/,
      );
      assert.equal(mocked.state.active, false);
      assert.equal(mocked.state.spawns, 2);
    },
  );
}
