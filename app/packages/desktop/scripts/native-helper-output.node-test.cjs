const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const helpers = [
  ["native-desktop-input", "buildNativeDesktopInput", "amble-input"],
  ["native-desktop-audio", "buildNativeDesktopAudio", "amble-audio"],
  ["native-virtual-display", "buildNativeVirtualDisplay", "amble-virtual-display"],
  ["native-privacy-curtain", "buildNativePrivacyCurtain", "amble-curtain"],
];

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "amble-helper-output-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function load(file, root, dependencies) {
  const module = { exports: {} };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, file), "utf8"),
    {
      module,
      exports: module.exports,
      __dirname: path.join(root, "scripts"),
      require: (name) => dependencies[name] ?? require(name),
      process: {
        arch: "arm64",
        execPath: process.execPath,
        env: {},
      },
      console: { log() {} },
    },
    { filename: file },
  );
  return module.exports;
}

for (const [directory, exported, binary] of helpers) {
  test(`${directory}: generated output preserves tracked runtime and compiler checks`, (t) => {
    const root = fixture(t);
    const old = path.join(root, "toolchain", directory, "runtime", binary);
    fs.mkdirSync(path.dirname(old), { recursive: true });
    fs.writeFileSync(old, "preserved tracked runtime");
    const commands = [];
    const child = {
      execFileSync(command, args) {
        commands.push([command, ...args]);
        if (command !== "xcrun") return;
        const index = args.indexOf(args[0] === "lipo" ? "-output" : "-o");
        assert(index >= 0);
        fs.writeFileSync(args[index + 1], Buffer.alloc(2048, 1));
      },
    };
    const build = load(`build-${directory}.cjs`, root, { "node:child_process": child })[exported];
    const generated = path.join(root, "dist", directory);
    const result = build("universal", generated);
    assert.equal(result, path.join(generated, binary));
    assert.equal(fs.readFileSync(old, "utf8"), "preserved tracked runtime");
    assert.equal(fs.statSync(result).size, 2048);
    assert.deepEqual(fs.readdirSync(generated), [binary]);
    for (const target of ["arm64-apple-macos13.0", "x86_64-apple-macos13.0"])
      assert(commands.some((args) => args.includes(target)));
    if (directory !== "native-desktop-input")
      assert(
        commands.some(
          (args) =>
            args[0] === "codesign" && args.includes("--verify") && args.includes("--strict"),
        ),
      );
    assert.throws(() => build("ia32", generated), /Unsupported/);
    // Existing development entry points still receive their old default path.
    assert.equal(build("arm64"), old);
    assert.equal(fs.statSync(old).size, 2048);
  });
}

test("beforePack selects the generated helper paths while retaining prerequisite gates", async (t) => {
  const root = fixture(t);
  const calls = [];
  const scripts = [];
  const dist = path.join(root, "dist");
  const context = { arch: 3, electronPlatformName: "darwin", packager: { config: {} } };
  const include = () => true;
  const stage = path.join(root, "protected");
  const prepared = { manifest: { entries: [] }, stage };
  for (const feature of ["marketplace", "provider-install"]) {
    const assets = path.join(dist, "features", feature, "assets");
    fs.mkdirSync(assets, { recursive: true });
    fs.writeFileSync(path.join(assets, "asset"), "fixture");
  }
  fs.writeFileSync(path.join(dist, "marketplace-public.json"), "null");
  const dependencies = {
    "./source-protection/file-filters.cjs": {
      createSourceInclusion: (value) => {
        assert.equal(value, context);
        calls.push("source-inclusion");
        return include;
      },
    },
    "./source-protection/index.cjs": {
      buildStage: async (value, desktop) => {
        assert.equal(value, context);
        assert.equal(desktop, root);
        calls.push("source-stage");
        return { stage };
      },
      prepareProtectedSources: async (options) => {
        assert.equal(options.desktop, root);
        assert.equal(options.include, include);
        assert.equal(options.stage, stage);
        calls.push("source-prepare");
        return prepared;
      },
      configureProtectedSources: (config, value) => {
        assert.equal(config, context.packager.config);
        assert.equal(value, prepared);
        calls.push("source-configure");
      },
      configureSourceMapCleanup: (value, sources) => {
        assert.equal(value, context);
        assert.equal(sources, prepared);
        calls.push("source-map-cleanup");
      },
    },
    "node:child_process": {
      execFileSync: (_command, args) => {
        scripts.push(path.basename(String(args?.[0] ?? "")));
        calls.push("generated-assets");
      },
    },
    "./check-server-dist-integrity.cjs": {
      resolveDist: () => "server-dist",
      verifyImageDecoderRuntime: () => calls.push("image-decoder"),
      verifyNativePreviewAssets: () => {},
    },
    "../../server/src/server/speech/providers/local/sherpa/native-runtime/check-package.cjs": {
      verifyPreparedSpeechTarget: () => calls.push("speech-admission"),
    },
    // Downloads a pinned release; its own test covers what is packaged.
    "./vendor-baguette.cjs": { vendorBaguette: async () => {} },
    "./vendor-serve-sim.cjs": { vendorServeSim: async () => {} },
    // Building the Mac development tools needs macOS (osacompile); this test is about order.
    "./development-tools/index.cjs": {
      buildMacDevelopmentTools: () => calls.push("mac-development-tools"),
    },
    "./build-linux-portal.cjs": {
      buildLinuxPortal: () => assert.fail("Mac must not build Linux helper"),
    },
  };
  for (const [directory, exported] of helpers)
    dependencies[`./build-${directory}.cjs`] = {
      [exported]: (arch, output) => {
        assert.equal(arch, "arm64");
        assert.equal(output, path.join(dist, directory));
        calls.push(directory);
      },
    };
  await load("before-pack.js", root, dependencies).default(context);
  assert.deepEqual(calls.slice(0, 3 + helpers.length), [
    "image-decoder",
    "speech-admission",
    "mac-development-tools",
    ...helpers.map(([name]) => name),
  ]);
  assert.equal(calls.filter((name) => name === "generated-assets").length, 2);
  assert.deepEqual(scripts, ["copy-marketplace-assets.cjs", "build-marketplace-config.cjs"]);
  assert.deepEqual(calls.slice(6 + helpers.length), [
    "source-inclusion",
    "source-stage",
    "source-prepare",
    "source-configure",
    "source-map-cleanup",
  ]);
});

test("Mac resource consumers select only generated helper directories", () => {
  const { load: yaml } = require("js-yaml");
  const config = yaml(fs.readFileSync(path.join(__dirname, "../electron-builder.yml"), "utf8"));
  for (const [directory] of helpers) {
    const resources = config.mac.extraResources.filter((row) => row.to === directory);
    assert.equal(resources.length, 1);
    assert.equal(resources[0].from, `dist/${directory}`);
  }
});
