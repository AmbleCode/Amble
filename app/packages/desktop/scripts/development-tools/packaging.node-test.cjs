const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { load } = require("js-yaml");
const { DmgTarget } = require("dmg-builder");
const { walkAsync } = require("@electron/osx-sign");
const {
  APP_NAME,
  buildMacDevelopmentTools,
  configureMacDevelopmentToolsDmg,
} = require("./index.cjs");
const desktop = path.resolve(__dirname, "../..");

test("Mac helper generation is execute-only, architecture-local and contains no installer execution", () => {
  for (const arch of ["arm64", "x64", "universal"]) {
    const calls = [];
    const app = buildMacDevelopmentTools(arch, {
      run: (...args) => calls.push(["run", ...args]),
      remove: (...args) => calls.push(["remove", ...args]),
      mkdir: (...args) => calls.push(["mkdir", ...args]),
      copy: (...args) => calls.push(["copy", ...args]),
      exists: () => true,
    });
    assert.equal(app, path.join(desktop, "dist", `development-tools-${arch}`, APP_NAME));
    assert.equal(calls[0][1], app);
    const commands = calls.filter(([kind]) => kind === "run");
    assert.deepEqual(
      commands.map(([, command]) => command),
      ["/usr/bin/osacompile", "/usr/bin/plutil"],
    );
    assert.deepEqual(commands[0][2], ["-x", "-o", app, path.join(__dirname, "setup.applescript")]);
    assert.ok(commands[1][2].includes("net.lyrestudio.development-tools"));
  }
  assert.throws(() => buildMacDevelopmentTools("../other"), /Unsupported/);
});

test("a failed helper build or missing executable fails packaging", () => {
  const operations = { remove() {}, mkdir() {}, copy() {}, exists: () => false };
  assert.throws(
    () =>
      buildMacDevelopmentTools("arm64", {
        ...operations,
        run() {
          throw new Error("compiler failed");
        },
      }),
    /compiler failed/,
  );
  assert.throws(
    () =>
      buildMacDevelopmentTools("arm64", {
        ...operations,
        run() {},
      }),
    /was not built/,
  );
});

test("actual DMG target sees the nested helper after hook composition and preserves app/Applications", async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "amble-dmg-tools-"));
  try {
    const config = load(readFileSync(path.join(desktop, "electron-builder.yml"), "utf8"));
    const packager = {
      config,
      appInfo: { productFilename: "Amble Studio" },
      platformSpecificBuildOptions: config.mac,
      getIconPath: async () => null,
      getResource: async () => null,
    };
    const target = new DmgTarget(packager, root);
    const context = { electronPlatformName: "darwin", appOutDir: root, packager };
    const main = path.join(root, "Amble Studio.app");
    const helper = path.join(main, "Contents", "Resources", "development-tools", APP_NAME);
    assert.throws(() => configureMacDevelopmentToolsDmg(context), /missing/);
    mkdirSync(path.join(helper, "Contents", "MacOS"), { recursive: true });
    writeFileSync(
      path.join(helper, "Contents", "MacOS", "applet"),
      Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0, 0]),
    );
    configureMacDevelopmentToolsDmg(context);
    configureMacDevelopmentToolsDmg(context);
    const resolved = await target.computeDmgOptions(main);
    assert.equal(resolved.contents.length, 3);
    assert.equal(resolved.contents[0].type, "file");
    assert.equal(
      resolved.contents[0].path,
      undefined,
      "builder substitutes this architecture's main app",
    );
    assert.equal(resolved.contents[1].path, "/Applications");
    assert.deepEqual(resolved.contents[2], {
      x: 270,
      y: 340,
      type: "file",
      path: helper,
      name: APP_NAME,
    });
    assert.equal(resolved.window.height, 460);
    // Use the actual signing dependency's discovery, not an assumed resource rule.
    const signable = await walkAsync(path.join(main, "Contents"));
    assert.ok(signable.includes(helper), "nested app must participate in recursive signing");
    assert.equal(config.mac.extraResources.filter((r) => r.to === "development-tools").length, 1);
    assert.match(
      config.mac.extraResources.find((r) => r.to === "development-tools").from,
      /\$\{arch\}/,
    );
    assert.deepEqual(config.mac.target, ["dmg", "zip"]);
    assert.ok(config.mac.notarize);
    assert.ok(config.files.includes("!dist/development-tools-*/**"));
    assert.equal(config.nsis.include, "scripts/nsis/installer.nsh");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("other platforms do not invoke or configure Mac setup", () => {
  assert.doesNotThrow(() => configureMacDevelopmentToolsDmg({ electronPlatformName: "win32" }));
  assert.doesNotThrow(() => configureMacDevelopmentToolsDmg({ electronPlatformName: "linux" }));
});

test("Mac helper retains explicit choices, vendor installers and truthful rechecks", () => {
  const source = readFileSync(path.join(__dirname, "setup.applescript"), "utf8");
  assert.match(source, /cancel button name "Done"/);
  assert.match(source, /if selectedTool is false then return/);
  assert.match(source, /my nodeStatus\(\)/);
  assert.match(source, /my gitStatus\(\)/);
  assert.match(source, /xcode-select -p/);
  assert.match(source, /xcode-select --install/);
  assert.match(source, /https:\/\/nodejs.org\/en\/download/);
  assert.match(source, /Opening the installer has not verified installation/);
  assert.doesNotMatch(source, /with administrator privileges|curl|sudo|brew install/);
});

test(
  "native AppleScript compiles on Mac through the external build environment",
  {
    skip: process.platform !== "darwin",
  },
  () => {
    const temp = realpathSync(os.tmpdir());
    assert.ok(
      temp.startsWith("/Volumes/New Volume/AmbleBuilds/"),
      "Run via the installed amble-build launcher",
    );
    const root = mkdtempSync(path.join(temp, "amble-tools-native-"));
    try {
      const result = spawnSync(
        "/usr/bin/osacompile",
        ["-x", "-o", path.join(root, APP_NAME), path.join(__dirname, "setup.applescript")],
        {
          encoding: "utf8",
          timeout: 30_000,
        },
      );
      assert.equal(result.status, 0, result.stdout + result.stderr);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);
