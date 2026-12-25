const assert = require("node:assert/strict");
const test = require("node:test");
const { readFileSync, statSync } = require("node:fs");
const path = require("node:path");
const { load } = require("js-yaml");
const { getPublishConfigs } = require("app-builder-lib/out/publish/PublishManager");
const { AppInfo } = require("app-builder-lib/out/appInfo");
const {
  getMainFileMatchers,
  getNodeModuleFileMatcher,
} = require("app-builder-lib/out/fileMatcher");
const { doMergeConfigs } = require("app-builder-lib/out/util/config/config");
const { expandMacro } = require("app-builder-lib/out/util/macroExpander");

test("locked native runtime packages cover the release build hosts", () => {
  const lock = JSON.parse(readFileSync(path.join(__dirname, "../../package-lock.json"), "utf8"));
  for (const [name, version] of [
    ["@img/sharp-darwin-arm64", "0.35.5"],
    ["@img/sharp-libvips-darwin-arm64", "1.3.4"],
    ["dmg-license", "1.0.11"],
    ["@img/sharp-linux-x64", "0.35.5"],
    ["@img/sharp-libvips-linux-x64", "1.3.4"],
  ]) {
    const dependency = lock.packages[`node_modules/${name}`];
    assert.equal(dependency?.version, version, `${name} must remain locked`);
    assert.equal(dependency?.optional, true, `${name} must remain platform-optional`);
    assert.match(dependency?.integrity ?? "", /^sha512-/u);
  }
});

test("speech acquisition replaces stock dependencies and denies pending targets", () => {
  const server = path.join(__dirname, "../server");
  const runtime = path.join(server, "src/server/speech/providers/local/sherpa/native-runtime");
  const descriptor = JSON.parse(readFileSync(path.join(runtime, "source.json"), "utf8"));
  const { assertTarget } = require(path.join(runtime, "integrity.cjs"));
  const lock = JSON.parse(readFileSync(path.join(__dirname, "../../package-lock.json"), "utf8"));
  assert.equal(lock.packages["packages/server"].dependencies["sherpa-onnx-node"], undefined);
  assert.equal(
    Object.keys(lock.packages).some((name) => /node_modules\/sherpa-onnx-/.test(name)),
    false,
  );
  for (const target of ["win32-x64", "linux-x64"]) {
    const record = assertTarget(target, descriptor);
    assert.match(record.archiveUrl, /-no-tts\.tar\.bz2$/);
    assert.match(record.archiveSha256, /^[a-f0-9]{64}$/);
    assert.match(record.addonArchiveUrl, /^https:\/\/registry\.npmjs\.org\//);
    assert.match(record.addonArchiveSha512, /^[a-f0-9]{128}$/);
  }
  // sherpa-onnx 2.0.3 has no qualified Mac payload yet: both Mac targets stay denied.
  assert.throws(
    () => assertTarget("darwin-arm64", descriptor),
    /NATIVE_SPEECH_PAYLOAD_UNQUALIFIED/,
  );
  assert.throws(() => assertTarget("darwin-x64", descriptor), /NATIVE_SPEECH_PAYLOAD_UNQUALIFIED/);
});

test("Linux package managers receive a valid package ID independently of the display name", () => {
  const config = load(readFileSync(path.join(__dirname, "electron-builder.yml"), "utf8"));
  const metadata = JSON.parse(readFileSync(path.join(__dirname, "package.json"), "utf8"));
  const appInfo = new AppInfo({ config, metadata }, undefined, config.linux);
  const names = ["deb", "rpm"].map(
    (target) => config[target]?.packageName ?? appInfo.linuxPackageName,
  );
  for (const name of names) assert.match(name, /^[a-z0-9][a-z0-9+.-]+$/u);
  assert.equal(names[0], names[1]);
  assert.equal(appInfo.sanitizedProductName, "Amble");
  assert.equal(appInfo.productFilename, "amble");
});

test("Linux filters incompatible Sharp variants before archive indexing and retains glibc files", () => {
  const config = doMergeConfigs([
    load(readFileSync(path.join(__dirname, "electron-builder.yml"), "utf8")),
  ]);
  const metadata = JSON.parse(readFileSync(path.join(__dirname, "package.json"), "utf8"));
  const appInfo = new AppInfo({ config, metadata });
  const packager = {
    config,
    projectDir: __dirname,
    buildResourcesDir: "assets",
    debugLogger: { isEnabled: false },
  };
  const stats = require("node:fs").statSync(__filename);
  const matcher = (platform) => {
    const destination = path.join(__dirname, "release", "app");
    const macroExpander = (pattern) => expandMacro(pattern, "x64", appInfo, { os: platform });
    const files = getMainFileMatchers(
      __dirname,
      destination,
      macroExpander,
      config[platform],
      { info: packager },
      path.join(__dirname, "release"),
      false,
    );
    const modules = getNodeModuleFileMatcher(
      __dirname,
      destination,
      macroExpander,
      config[platform],
      packager,
    );
    return (file) => {
      const filters = file.startsWith("node_modules/") ? [modules] : files;
      return filters.some((filter) => filter.createFilter()(path.join(__dirname, file), stats));
    };
  };
  const linux = matcher("linux");
  for (const arch of ["x64", "arm64"]) {
    for (const name of [`sharp-linuxmusl-${arch}`, `sharp-libvips-linuxmusl-${arch}`]) {
      assert.equal(linux(`node_modules/@img/${name}/package.json`), false);
      assert.equal(linux(`node_modules/@img/${name}/lib/binding.node`), false);
      assert.equal(matcher("win")(`node_modules/@img/${name}/package.json`), true);
    }
    assert.equal(linux(`node_modules/@img/sharp-linux-${arch}/package.json`), true);
    assert.equal(linux(`node_modules/@img/sharp-linux-${arch}/lib/binding.node`), true);
    assert.equal(linux(`node_modules/@img/sharp-libvips-linux-${arch}/lib/libvips.so`), true);
  }
  assert.equal(linux("node_modules/node-pty/build/Release/pty.node"), true);
  assert.equal(linux("node_modules/@amble/server/src/private.ts"), false);
  for (const platform of ["linux", "win", "mac"]) {
    const included = matcher(platform);
    assert.equal(included("dist/main.js"), true);
    assert.equal(included("package.json"), true);
    for (const file of [
      "src/main.ts",
      "dist/main.js.map",
      "dist/main.d.ts",
      "dist/main.d.mts",
      "dist/main.d.cts",
      "node_modules/@anthropic-ai/sdk/index.d.mts",
      "node_modules/@anthropic-ai/sdk/index.d.cts",
      "dist/main.test.js",
      "node_modules/fast-json-stable-stringify/benchmark/test.json",
      "AGENTS.md",
    ]) {
      assert.equal(
        included(file),
        false,
        `${platform} must exclude ${file} after config normalization`,
      );
    }
  }
});

test(
  "Mac helpers inherit Amble network purpose without changing their identity",
  { skip: process.platform !== "darwin" },
  () => {
    const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require("node:fs");
    const { tmpdir } = require("node:os");
    const { execFileSync } = require("node:child_process");
    const { applyMacPermissionDescriptions } = require("./scripts/mac-permissions.cjs");
    const temp = mkdtempSync(path.join(tmpdir(), "amble-mac-brand-"));
    try {
      const contents = path.join(temp, "Amble.app", "Contents");
      const helper = path.join(contents, "Frameworks", "Amble Helper.app", "Contents");
      mkdirSync(helper, { recursive: true });
      const config = load(readFileSync(path.join(__dirname, "electron-builder.yml"), "utf8"));
      const description = config.mac.extendInfo.NSLocalNetworkUsageDescription;
      const document = (body) =>
        `<?xml version="1.0"?><plist version="1.0"><dict>${body}</dict></plist>`;
      writeFileSync(
        path.join(contents, "Info.plist"),
        document(
          `<key>CFBundleDisplayName</key><string>Amble</string><key>NSLocalNetworkUsageDescription</key><string>${description}</string><key>NSBonjourServices</key><array><string>_originai._tcp</string></array>`,
        ),
      );
      const helperPlist = path.join(helper, "Info.plist");
      writeFileSync(
        helperPlist,
        document(
          "<key>CFBundleDisplayName</key><string>Amble Helper</string><key>CFBundleIdentifier</key><string>net.lyrestudio.lyre.desktop.helper</string><key>UnrelatedSetting</key><true/>",
        ),
      );
      assert.equal(applyMacPermissionDescriptions(path.dirname(contents)), 1);
      const actual = JSON.parse(
        execFileSync("/usr/bin/plutil", ["-convert", "json", "-o", "-", helperPlist], {
          encoding: "utf8",
        }),
      );
      assert.equal(actual.NSLocalNetworkUsageDescription, description);
      assert.deepEqual(actual.NSBonjourServices, ["_originai._tcp"]);
      assert.equal(actual.CFBundleIdentifier, "net.lyrestudio.lyre.desktop.helper");
      assert.equal(actual.UnrelatedSetting, true);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  },
);

test("Mac bundle and helper references match the actual builder identity resolver", () => {
  const config = load(readFileSync(path.join(__dirname, "electron-builder.yml"), "utf8"));
  const metadata = JSON.parse(readFileSync(path.join(__dirname, "package.json"), "utf8"));
  const appInfo = new AppInfo({ config, metadata }, undefined, config.mac);
  assert.equal(appInfo.productFilename, "Amble");
  assert.equal(appInfo.sanitizedProductName, "Amble");
  assert.match(config.mac.extendInfo.NSLocalNetworkUsageDescription, /^Amble /);
  assert.doesNotMatch(config.mac.extendInfo.NSLocalNetworkUsageDescription, /paseo|lyre/i);
  assert.deepEqual(config.mac.extendInfo.NSBonjourServices, ["_originai._tcp"]);
  const shim = readFileSync(path.join(__dirname, "bin/amble"), "utf8");
  if (process.platform !== "win32") {
    assert.notEqual(statSync(path.join(__dirname, "bin/amble")).mode & 0o111, 0);
    assert.notEqual(statSync(path.join(__dirname, "../cli/bin/amble")).mode & 0o111, 0);
  }
  assert.ok(
    shim.includes(
      `/Frameworks/${appInfo.sanitizedProductName} Helper (Plugin).app/Contents/MacOS/${appInfo.sanitizedProductName} Helper (Plugin)`,
    ),
  );
});

test("staged desktop configuration resolves no publisher for any platform", async () => {
  const config = load(readFileSync(path.join(__dirname, "electron-builder.yml"), "utf8"));
  assert.equal(config.publish, null);
  for (const platform of ["mac", "linux", "win"]) {
    // Use the real builder resolver; fail if it reaches repository/token inference.
    const packager = {
      config,
      platformSpecificBuildOptions: config[platform],
      get info() {
        throw new Error("Publisher inference must not run for staged Amble");
      },
    };
    assert.equal(await getPublishConfigs(packager, null, null, true), null);
  }
});

test("the normal desktop build explicitly disables publication", () => {
  const pkg = JSON.parse(readFileSync(path.join(__dirname, "package.json"), "utf8"));
  // The build runs electron-builder directly or through build:package, which wraps it; either way
  // the final argument that reaches electron-builder is --publish never.
  const viaPackage = /(?:^|&& )npm run build:package -- --publish never$/.test(pkg.scripts.build);
  assert.ok(
    viaPackage
      ? /(electron-builder|run-electron-builder\.cjs) /.test(pkg.scripts["build:package"])
      : /(electron-builder|run-electron-builder\.cjs) .*--publish never$/.test(pkg.scripts.build),
  );
  assert.doesNotMatch(pkg.scripts["build:package"] ?? "", /--publish (?!never)/);
});

test("update config pins Amble's public feed on every desktop platform without changing identity", async () => {
  const { getConfig, validateConfiguration } = require("app-builder-lib/out/util/config/config");
  const { normalizeOptions } = require("electron-builder/out/builder");
  const options = normalizeOptions({
    mac: ["dmg", "zip"],
    config: "electron-builder.updates.cjs",
    publish: "never",
  });
  assert.equal(options.publish, "never");
  assert.equal(options.config, "electron-builder.updates.cjs");
  const config = await getConfig(__dirname, path.join(__dirname, options.config));
  validateConfiguration(config);
  assert.equal(config.extraMetadata.ambleMacUpdates, true);
  assert.equal(config.extraMetadata.ambleWindowsUpdates, true);
  assert.equal(config.extraMetadata.ambleLinuxUpdates, true);
  assert.equal(config.forceCodeSigning, true);
  assert.equal(config.mac.notarize, true);
  const pkg = JSON.parse(readFileSync(path.join(__dirname, "package.json"), "utf8"));
  for (const script of ["build:mac:updates", "build:win:updates", "build:linux:updates"]) {
    assert.ok(
      pkg.scripts[script].endsWith(
        "electron-builder --config electron-builder.updates.cjs --publish never",
      ),
      `${script} must stay unpublished by default`,
    );
  }
  const base = await getConfig(__dirname, path.join(__dirname, "electron-builder.yml"));
  for (const key of [
    "appId",
    "productName",
    "executableName",
    "protocols",
    "afterPack",
    "afterSign",
    "files",
  ]) {
    assert.deepEqual(config[key], base[key]);
  }
  for (const platform of ["mac", "linux", "win"]) {
    const publishers = await getPublishConfigs(
      {
        config,
        platformSpecificBuildOptions: config[platform],
        expandMacro: (value) => value,
        info: {
          config,
          appInfo: { channel: null },
          get repositoryInfo() {
            throw new Error("Must not infer publisher or credentials");
          },
        },
      },
      null,
      null,
      true,
    );
    assert.deepEqual(publishers, [
      {
        provider: "github",
        owner: "AmbleCode",
        repo: "amble-releases",
        private: false,
        releaseType: "release",
      },
    ]);
  }
});

test("real MacUpdater resolves the combined feed to the matching signed ZIP", async (t) => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require("node:fs");
  const { createHash } = require("node:crypto");
  const { tmpdir } = require("node:os");
  const childProcess = require("node:child_process");
  const { MacUpdater } = require("electron-updater/out/MacUpdater");
  const { GitHubProvider } = require("electron-updater/out/providers/GitHubProvider");
  const { parseUpdateInfo } = require("electron-updater/out/providers/Provider");
  const { expectedDesktopAssets, stageDesktopUpdateRelease } =
    await import("../../../scripts/foundation-desktop-updates.mjs");
  const root = mkdtempSync(path.join(tmpdir(), "amble-native-feed-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const version = "0.1.2";
  for (const [group, names] of Object.entries(expectedDesktopAssets(version))) {
    const directory = path.join(root, "input", group);
    mkdirSync(directory, { recursive: true });
    const sums = names.map((name) => {
      writeFileSync(path.join(directory, name), name);
      return `${createHash("sha256").update(name).digest("hex")}  ${name}`;
    });
    writeFileSync(
      path.join(directory, group === "linux" ? "SHA256SUMS-linux.txt" : "SHA256SUMS.txt"),
      sums.join("\n") + "\n",
    );
  }
  stageDesktopUpdateRelease(path.join(root, "input"), path.join(root, "output"), version);
  const parsed = parseUpdateInfo(
    readFileSync(path.join(root, "output/latest-mac.yml"), "utf8"),
    "latest-mac.yml",
    "https://github.com/AmbleCode/amble-releases",
  );
  const provider = new GitHubProvider(
    { provider: "github", owner: "AmbleCode", repo: "amble-releases", private: false },
    {},
    { platform: "darwin", executor: {} },
  );
  const info = { ...parsed, tag: `v${version}` };
  const archDescriptor = Object.getOwnPropertyDescriptor(process, "arch");
  t.after(() => Object.defineProperty(process, "arch", archDescriptor));
  for (const [arch, rosetta, expected] of [
    ["x64", false, "x64"],
    ["arm64", false, "arm64"],
    ["x64", true, "arm64"],
  ]) {
    Object.defineProperty(process, "arch", { value: arch, configurable: true });
    const exec = t.mock.method(childProcess, "execFileSync", (command) => {
      if (command === "sysctl") return `sysctl.proc_translated: ${Number(rosetta)}`;
      return arch === "arm64" ? "Darwin ARM64" : "Darwin X86_64";
    });
    const file = await MacUpdater.prototype.doDownloadUpdate.call(
      {
        debug() {},
        _logger: { info() {}, warn() {} },
        executeDownload: async ({ fileInfo }) => fileInfo,
      },
      { updateInfoAndProvider: { provider, info } },
    );
    assert.equal(
      file.url.href,
      `https://github.com/AmbleCode/amble-releases/releases/download/v${version}/Amble-${version}-${expected}.zip`,
    );
    assert.equal(
      file.info.sha512,
      parsed.files.find((item) => item.url.endsWith(`-${expected}.zip`)).sha512,
    );
    exec.mock.restore();
  }
});

test("real NSIS and AppImage updaters resolve the staged feeds to the matching artifacts", async (t) => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require("node:fs");
  const { createHash } = require("node:crypto");
  const { tmpdir } = require("node:os");
  const { NsisUpdater } = require("electron-updater/out/NsisUpdater");
  const { AppImageUpdater } = require("electron-updater/out/AppImageUpdater");
  const { DebUpdater } = require("electron-updater/out/DebUpdater");
  const { RpmUpdater } = require("electron-updater/out/RpmUpdater");
  const { GitHubProvider } = require("electron-updater/out/providers/GitHubProvider");
  const { parseUpdateInfo } = require("electron-updater/out/providers/Provider");
  const { expectedDesktopAssets, stageDesktopUpdateRelease } =
    await import("../../../scripts/foundation-desktop-updates.mjs");
  const root = mkdtempSync(path.join(tmpdir(), "amble-native-feed-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const version = "0.1.2";
  for (const [group, names] of Object.entries(expectedDesktopAssets(version))) {
    const directory = path.join(root, "input", group);
    mkdirSync(directory, { recursive: true });
    const sums = names.map((name) => {
      writeFileSync(path.join(directory, name), name);
      return `${createHash("sha256").update(name).digest("hex")}  ${name}`;
    });
    writeFileSync(
      path.join(directory, group === "linux" ? "SHA256SUMS-linux.txt" : "SHA256SUMS.txt"),
      sums.join("\n") + "\n",
    );
  }
  stageDesktopUpdateRelease(path.join(root, "input"), path.join(root, "output"), version);
  for (const [channelFile, Updater, platform, expected] of [
    ["latest.yml", NsisUpdater, "win32", "Amble-Setup-0.1.2-x64.exe"],
    ["latest-linux.yml", AppImageUpdater, "linux", "Amble-x86_64.AppImage"],
    ["latest-linux.yml", DebUpdater, "linux", "Amble-0.1.2-amd64.deb"],
    ["latest-linux.yml", RpmUpdater, "linux", "Amble-0.1.2-x86_64.rpm"],
  ]) {
    const parsed = parseUpdateInfo(
      readFileSync(path.join(root, `output/${channelFile}`), "utf8"),
      channelFile,
      "https://github.com/AmbleCode/amble-releases",
    );
    const provider = new GitHubProvider(
      { provider: "github", owner: "AmbleCode", repo: "amble-releases", private: false },
      {},
      { platform, executor: {} },
    );
    const info = { ...parsed, tag: `v${version}` };
    const file = await Updater.prototype.doDownloadUpdate.call(
      {
        debug() {},
        _logger: { info() {}, warn() {}, error() {} },
        executeDownload: async ({ fileInfo }) => fileInfo,
      },
      { updateInfoAndProvider: { provider, info } },
    );
    assert.equal(
      file.url.href,
      `https://github.com/AmbleCode/amble-releases/releases/download/v${version}/${expected}`,
    );
    assert.equal(file.info.sha512, parsed.files.find((item) => item.url === expected).sha512);
  }
});
