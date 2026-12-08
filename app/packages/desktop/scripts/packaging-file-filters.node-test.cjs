const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { createRequire } = require("node:module");
const provider = createRequire(process.env.LYRE_BUILD_TEST_CLI || __filename);
const { getConfig } = provider("app-builder-lib/out/util/config/config");
const { getNodeModuleFileMatcher, getMainFileMatchers, FileMatcher } = provider(
  "app-builder-lib/out/fileMatcher",
);
const { AppInfo } = provider("app-builder-lib/out/appInfo");
const { expandMacro } = provider("app-builder-lib/out/util/macroExpander");
const { Platform } = provider("app-builder-lib/out/core");
const desktop = path.resolve(__dirname, "..");

test("package-owned generator exclusions retain nested foreign runtime and existing security exclusions", async () => {
  const config = await getConfig(desktop, "electron-builder.updates.cjs", {
    forceCodeSigning: false,
  });
  const destination = path.join(desktop, "not-created-filter-test-output");
  const metadata = JSON.parse(fs.readFileSync(path.join(desktop, "package.json")));
  const info = {
    appDir: desktop,
    projectDir: desktop,
    nodePackageName: metadata.name,
    config,
    metadata: { ...metadata, ...config.extraMetadata },
    debugLogger: { isEnabled: false },
  };
  info.appInfo = new AppInfo(info, null, config.win);
  const macro = (value) =>
    expandMacro(value, "x64", info.appInfo, { os: Platform.WINDOWS.buildConfigurationKey });
  const matcher = getNodeModuleFileMatcher(desktop, destination, macro, config.win || {}, info);
  const filter = new FileMatcher(desktop, destination, macro, matcher.patterns).createFilter();
  const cases = [
    ["node_modules/@getpaseo/protocol/codegen/generate.js", false],
    ["node_modules/@getpaseo/server/node_modules/@getpaseo/protocol/codegen/generate.js", false],
    [
      "node_modules/@getpaseo/server/node_modules/@modelcontextprotocol/sdk/node_modules/ajv/dist/compile/codegen/index.js",
      true,
    ],
    ["node_modules/foreign/node_modules/@getpaseo/protocol/codegen/generate.js", false],
    ["node_modules/@getpaseo/server/node_modules/foreign-runtime/lib/codegen/runtime.js", true],
    ["node_modules/ajv/dist/compile/codegen/index.js", true],
    ["node_modules/@getpaseo/protocol/src/private.js", false],
    ["node_modules/@getpaseo/server/scripts/generate.js", false],
    ["node_modules/@getpaseo/server/node_modules/foreign-runtime/codegen/runtime.js.map", false],
    ["node_modules/@getpaseo/server/node_modules/foreign-runtime/codegen/types.d.ts", false],
    ["node_modules/@getpaseo/server/node_modules/foreign-runtime/.env.local", false],
    ["node_modules/@getpaseo/server/node_modules/foreign-runtime/.lyre/secret.js", false],
    ["node_modules/@getpaseo/server/node_modules/foreign-runtime/tests/sample.js", false],
  ];
  for (const [relative, expected] of cases) {
    const stat = fs.lstatSync(__filename);
    stat.moduleName = "fixture";
    stat.moduleRootPath = path.dirname(relative);
    stat.moduleFullFilePath = path.join(...relative.split("/"));
    assert.equal(filter(path.join(desktop, ...relative.split("/")), stat), expected, relative);
  }
  assert.equal(fs.existsSync(destination), false);
});

test("first-party main selection excludes compiled E2E and retains runtime siblings", async () => {
  const config = await getConfig(desktop, "electron-builder.updates.cjs", {
    forceCodeSigning: false,
  });
  const metadata = JSON.parse(fs.readFileSync(path.join(desktop, "package.json")));
  const info = {
    config,
    projectDir: desktop,
    buildResourcesDir: path.join(desktop, "assets"),
    debugLogger: { isEnabled: false },
  };
  const appInfo = new AppInfo({ config, metadata });
  const macro = (value) =>
    expandMacro(value, "x64", appInfo, { os: Platform.WINDOWS.buildConfigurationKey });
  const out = path.join(desktop, "not-created-main-filter-output");
  const matchers = getMainFileMatchers(
    desktop,
    path.join(out, "app"),
    macro,
    config.win || {},
    { info },
    out,
    false,
  );
  const actual = path.join(
    desktop,
    "dist/features/manager-suite/manager-background-lifecycle/native-process.e2e.js",
  );
  const stat = fs.lstatSync(actual);
  assert.equal(
    matchers.some((matcher) => matcher.createFilter()(actual, stat)),
    false,
  );
  for (const [relative, expected] of [
    ["dist/runtime.js", true],
    ["dist/native-process.e2e.js", false],
    ["dist/native-process.e2e.cjs", false],
    ["dist/runtime.test.js", false],
    ["dist/runtime.spec.cjs", false],
  ])
    assert.equal(
      matchers.some((matcher) => matcher.createFilter()(path.join(desktop, relative), stat)),
      expected,
      relative,
    );
  assert.equal(fs.existsSync(out), false);
});

// Payload trimming (perf, 2026-11-07). The node_modules matcher is the real
// electron-builder one, built from the real merged config (global + platform files).
async function nodeModuleFilter(platform, arch) {
  const config = await getConfig(desktop, "electron-builder.updates.cjs", {
    forceCodeSigning: false,
  });
  const destination = path.join(desktop, "not-created-trim-test-output");
  const metadata = JSON.parse(fs.readFileSync(path.join(desktop, "package.json")));
  const info = {
    appDir: desktop,
    projectDir: desktop,
    nodePackageName: metadata.name,
    config,
    metadata: { ...metadata, ...config.extraMetadata },
    debugLogger: { isEnabled: false },
  };
  info.appInfo = new AppInfo(info, null, config[platform.buildConfigurationKey]);
  const macro = (value) =>
    expandMacro(value, arch, info.appInfo, { os: platform.buildConfigurationKey });
  const matcher = getNodeModuleFileMatcher(
    desktop,
    destination,
    macro,
    config[platform.buildConfigurationKey] || {},
    info,
  );
  const filter = new FileMatcher(desktop, destination, macro, matcher.patterns).createFilter();
  return (relative) => {
    const stat = fs.lstatSync(__filename);
    stat.moduleName = "fixture";
    stat.moduleRootPath = path.dirname(relative);
    stat.moduleFullFilePath = path.join(...relative.split("/"));
    return filter(path.join(desktop, ...relative.split("/")), stat);
  };
}

const onnx = (platform, arch, file = "onnxruntime_binding.node") =>
  `node_modules/onnxruntime-node/bin/napi-v6/${platform}/${arch}/${file}`;

test("every target drops the other architecture of onnxruntime-node (platform is pruned in after-pack)", async () => {
  for (const platform of [Platform.WINDOWS, Platform.MAC, Platform.LINUX]) {
    for (const arch of ["x64", "arm64"]) {
      const keep = await nodeModuleFilter(platform, arch);
      const otherArch = arch === "x64" ? "arm64" : "x64";
      const label = `${platform.name}/${arch}`;
      for (const slice of ["darwin", "linux", "win32"]) {
        assert.equal(
          keep(onnx(slice, arch)),
          true,
          `${label} keeps ${slice}/${arch} for after-pack to judge`,
        );
        assert.equal(keep(onnx(slice, arch, "libonnxruntime.so.1")), true, label);
        assert.equal(keep(onnx(slice, otherArch)), false, `${label} drops ${slice}/${otherArch}`);
        assert.equal(keep(onnx(slice, otherArch, "DirectML.dll")), false, label);
      }
      // The JavaScript side of the package is shared by every slice.
      assert.equal(keep("node_modules/onnxruntime-node/dist/index.js"), true, label);
      assert.equal(keep("node_modules/onnxruntime-node/package.json"), true, label);
    }
  }
});

test("the React Native toolchain and third-party TypeScript sources are not packaged", async () => {
  const keep = await nodeModuleFilter(Platform.WINDOWS, "x64");
  const dropped = [
    "node_modules/react-native/package.json",
    "node_modules/react-native/sdks/hermesc/win64-bin/hermesc.exe",
    "node_modules/@react-native/debugger-frontend/dist/index.html",
    "node_modules/@react-native/codegen/lib/index.js",
    "node_modules/metro/src/index.js",
    "node_modules/metro-config/src/index.js",
    "node_modules/metro-transform-worker/src/index.js",
    "node_modules/hermes-parser/dist/index.js",
    "node_modules/hermes-estree/dist/index.js",
    "node_modules/react-devtools-core/dist/backend.js",
    "node_modules/@lyre/plugin/node_modules/react-native/index.js",
    "node_modules/effect/src/Effect.ts",
    "node_modules/effect/src/unstable/ai/Chat.ts",
    "node_modules/@anthropic-ai/sdk/src/index.ts",
    "node_modules/ajv/lib/ajv.ts",
    "node_modules/typescript/bin/tsc",
    "node_modules/typescript/lib/_tsc.js",
    "node_modules/typescript/lib/tsc.js",
  ];
  for (const relative of dropped) assert.equal(keep(relative), false, relative);
  const kept = [
    "node_modules/effect/dist/Effect.js",
    "node_modules/effect/dist/index.js",
    "node_modules/effect/package.json",
    // typescript stays a runtime module for the plugin import reader and code intelligence.
    "node_modules/typescript/lib/typescript.js",
    "node_modules/typescript/package.json",
    "node_modules/playwright-core/index.js",
    "node_modules/react/index.js",
    "node_modules/react-is/index.js",
    "node_modules/ws/index.js",
    "node_modules/metrics-reporter/index.js",
    "node_modules/react-nativeish/index.js",
    "node_modules/@getpaseo/server/dist/src/server/index.js",
  ];
  for (const relative of kept) assert.equal(keep(relative), true, relative);
});

test("no package in the production closure resolves its runtime entry to TypeScript or the trimmed toolchain", () => {
  // Static guard: the packaged exclusions above are only safe while first-party runtime
  // code never imports the React Native toolchain. Source files are scanned, tests aside.
  const roots = [
    "desktop",
    "server",
    "cli",
    "client",
    "relay",
    "highlight",
    "document-readers",
    "protocol",
  ].map((name) => path.resolve(desktop, "..", name, "src"));
  const forbidden =
    /(?:require\(\s*|from\s+|import\(\s*)["'](?:react-native(?:\/[^"']*)?|@react-native\/[^"']+|metro(?:-[a-z-]+)?(?:\/[^"']*)?|hermes-(?:parser|estree)|react-devtools-core(?:\/[^"']*)?)["']/;
  // The plugin scaffolds write these specifiers into generated author projects as text; the CLI never imports them.
  const scaffoldText = new Set([
    "cli/src/commands/plugin/scaffold.ts",
    "cli/src/commands/plugin/templates.ts",
  ]);
  const offenders = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules" && entry.name !== "test-fixtures") walk(file);
      } else if (
        /\.(?:ts|tsx|js|mjs|cjs)$/.test(entry.name) &&
        !/\.(?:test|spec|e2e|node-test)\./.test(entry.name) &&
        !entry.name.endsWith(".d.ts")
      ) {
        const relative = path.relative(path.resolve(desktop, ".."), file).split(path.sep).join("/");
        if (!scaffoldText.has(relative) && forbidden.test(fs.readFileSync(file, "utf8")))
          offenders.push(relative);
      }
    }
  };
  for (const root of roots) if (fs.existsSync(root)) walk(root);
  assert.deepEqual(offenders, []);
});
