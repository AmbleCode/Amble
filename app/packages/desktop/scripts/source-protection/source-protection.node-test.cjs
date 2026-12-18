const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { load } = require("js-yaml");
const esbuild = require("esbuild");
const asar = require("@electron/asar");
const { AppInfo } = require("app-builder-lib/out/appInfo");
const {
  getMainFileMatchers,
  getNodeModuleFileMatcher,
  getFileMatchers,
} = require("app-builder-lib/out/fileMatcher");
const { AsarPackager } = require("app-builder-lib/out/asar/asarUtil");
const { computeFileSets } = require("app-builder-lib/out/util/appFileCopier");
const { getConfig, doMergeConfigs } = require("app-builder-lib/out/util/config/config");
const { expandMacro } = require("app-builder-lib/out/util/macroExpander");
const {
  transformJavascript,
  prepareProtectedSources,
  configureProtectedSources,
  verifyProtectedPayload,
  buildStage,
} = require("./index.cjs");
const { createSourceInclusion } = require("./file-filters.cjs");
const { MANIFEST, OMIT, inputsForDesktop } = require("./policy.cjs");
const desktop = path.resolve(__dirname, "../..");
// Synthetic payloads carry no vendored Kokoro tree; the pin gate has its own test below.
const noVendor = { vendorCheck: () => undefined };

test("source policy omits QA directory segments without hiding runtime coverage modules", () => {
  for (const name of [
    "coverage.js",
    "server/features/agent-session/safe-rewind/coverage.js",
    "coverage-tools/index.js",
    "__tests__helper.js",
  ])
    assert.equal(OMIT.test(name), false, name);
  for (const name of [
    "coverage/index.js",
    "nested/coverage/index.js",
    "__tests__/index.js",
    "nested/__fixtures__/data.js",
    "runtime.test.js",
    "runtime.spec.cjs",
    "runtime.e2e.js",
    "nested/native-process.e2e.cjs",
    "runtime.js.map",
    "runtime.d.ts",
    "runtime.tsbuildinfo",
  ])
    assert.equal(OMIT.test(name), true, name);
});

async function fixture(t) {
  const cache = path.join(desktop, ".cache");
  await fs.mkdir(cache, { recursive: true });
  const root = await fs.mkdtemp(path.join(cache, "protection-test-"));
  t.after(async () => {
    asar.uncacheAll();
    assert.equal(path.dirname(await fs.realpath(root)), await fs.realpath(cache));
    await fs.rm(root, { recursive: true, force: true });
  });
  const inputs = inputsForDesktop(desktop);
  for (const input of inputs) input.from = path.join(root, "input", input.name);
  for (const input of inputs) {
    await fs.mkdir(input.from, { recursive: true });
    await fs.writeFile(
      path.join(input.from, "entry.js"),
      "export const answer = (value) => value + 1; // private implementation\n",
    );
    await fs.writeFile(path.join(input.from, "entry.js.map"), '{"version":3}');
    await fs.writeFile(path.join(input.from, "entry.d.ts"), "export declare const answer: number;");
  }
  const controller = path.join(
    inputs.find((input) => input.name === "server").from,
    "server/features/agent-session/task-budgets/controller.js",
  );
  await fs.mkdir(path.dirname(controller), { recursive: true });
  await fs.writeFile(
    controller,
    'export class TaskBudgetController { snapshot() { return "lyre.taskBudget"; } }',
  );
  return { root, inputs };
}

function packagerFor(config, projectDir = desktop) {
  const metadata = require("../../package.json");
  const info = {
    config,
    projectDir,
    buildResourcesDir: "assets",
    debugLogger: { isEnabled: false },
  };
  const appInfo = new AppInfo({ config, metadata });
  return {
    info,
    config,
    projectDir,
    platformSpecificBuildOptions: config.win,
    expandMacro: (pattern) => expandMacro(pattern, "x64", appInfo, { os: "win" }),
  };
}

test("minification preserves exported values, names and private map positions", async () => {
  const source =
    "export class MeaningfulError extends Error {}\nexport const apply = (v) => v + 3; // implementation detail";
  const transformed = await transformJavascript(source, { name: "example.js" });
  const module = await import(
    "data:text/javascript;base64," + Buffer.from(transformed.code).toString("base64")
  );
  assert.equal(module.apply(4), 7);
  assert.equal(module.MeaningfulError.name, "MeaningfulError");
  assert.ok(!transformed.code.includes("implementation detail"));
  assert.ok(!transformed.code.includes("sourceMappingURL"));
  assert.ok(JSON.parse(transformed.map).mappings.startsWith(";"));
  assert.ok(JSON.parse(transformed.map).sourcesContent.includes(source));
});

test("a hashbang stays on the first line with exact private map positions", async () => {
  const source = "#!/usr/bin/env node\nexport const answer = 42;\n";
  const transformed = await transformJavascript(source, { name: "cli.mjs" });
  assert.match(transformed.code, /^#!\/usr\/bin\/env node\n\/\/ Modified by Amble/);
  await esbuild.transform(transformed.code, { loader: "js", format: "esm" });
  const map = JSON.parse(transformed.map);
  assert.ok(map.mappings.startsWith(";;"));
});

test("source secrets are denied before string obfuscation without echoing their value", async () => {
  const secret = "ghp_" + "x".repeat(36);
  await assert.rejects(
    transformJavascript(`export const key = '${secret}';`, { name: "secret.js", obfuscate: true }),
    (error) => {
      assert.match(error.message, /RELEASE_SOURCE_INPUT_DENIED.*GitHub token/);
      assert.ok(!error.message.includes(secret));
      return true;
    },
  );
  await assert.rejects(
    transformJavascript("const x = 1; //# sourceMappingURL=data:application/json;base64,e30=", {
      name: "inline.js",
    }),
    /RELEASE_INLINE_MAP_DENIED/,
  );
});

test("the real obfuscated task controller preserves cancellation, stale-run denial and export names", async (t) => {
  const { root } = await fixture(t);
  const source = await fs.readFile(
    path.resolve(desktop, "../server/src/features/agent-session/task-budgets/controller.ts"),
    "utf8",
  );
  const compiled = await esbuild.transform(source, { loader: "ts", target: "es2022" });
  const baselineFile = path.join(root, "baseline.mjs");
  const protectedFile = path.join(root, "protected.mjs");
  await fs.writeFile(baselineFile, compiled.code);
  const transformed = await transformJavascript(compiled.code, {
    name: "server/dist/server/features/agent-session/task-budgets/controller.js",
    obfuscate: true,
  });
  await fs.writeFile(protectedFile, transformed.code);
  const original = await import(pathToFileURL(baselineFile).href);
  const protectedModule = await import(pathToFileURL(protectedFile).href);
  assert.deepEqual(Object.keys(protectedModule), Object.keys(original));
  assert.equal(protectedModule.TaskBudgetController.name, original.TaskBudgetController.name);
  assert.equal(protectedModule.TASK_BUDGET_LABEL, original.TASK_BUDGET_LABEL);
  assert.ok(!transformed.code.includes('"lyre.taskBudget"'));
  const run = async (module) => {
    const cancellations = [];
    let current = true;
    const owner = new module.TaskBudgetController({
      current: () => current,
      cancel: async (...ids) => {
        cancellations.push(ids);
        return "settled";
      },
    });
    const limits = { runningSeconds: null, reportedCostUsd: 0.3 };
    owner.start("agent", "run", "amble-ai", limits, new Date("2026-10-14T12:00:00Z"));
    owner.report("agent", "foreign", { totalCostUsd: 99 });
    current = false;
    owner.report("agent", "run", { totalCostUsd: 99 });
    assert.equal(owner.snapshot("agent", limits).reportedCostUsd, null);
    current = true;
    owner.report("agent", "run", { totalCostUsd: 0.3, inputTokens: 5 });
    await Promise.resolve();
    const snapshot = owner.snapshot("agent", limits);
    assert.equal(snapshot.stop, "execution_stopped");
    assert.deepEqual(cancellations, [["agent", "run"]]);
    owner.dispose();
    return { ...snapshot, reportedAt: null };
  };
  assert.deepEqual(await run(protectedModule), await run(original));
  assert.ok(JSON.parse(transformed.obfuscationMap).mappings.startsWith(";"));
});

test("staging leaves inputs unchanged, hides maps and verifies every emitted archive/resource script", async (t) => {
  const { root, inputs } = await fixture(t);
  const original = await fs.readFile(path.join(inputs[0].from, "entry.js"));
  const prepared = await prepareProtectedSources({ desktop: root, inputs });
  assert.deepEqual(await fs.readFile(path.join(inputs[0].from, "entry.js")), original);
  assert.equal(prepared.manifest.entries.length, 10);
  assert.ok(
    await fs.stat(path.join(prepared.stage, "private-maps/desktop/dist/entry.js.minify.map")),
  );
  await assert.rejects(fs.stat(path.join(prepared.mappings[0].staged, "entry.js.map")), /ENOENT/);
  await assert.rejects(fs.stat(path.join(prepared.mappings[0].staged, "entry.d.ts")), /ENOENT/);
  const archiveInput = path.join(root, "archive");
  const resources = path.join(root, "payload/resources");
  await fs.mkdir(resources, { recursive: true });
  for (const input of prepared.mappings) {
    await fs.cp(
      input.staged,
      path.join(input.location === "archive" ? archiveInput : resources, input.to),
      { recursive: true },
    );
  }
  const archive = path.join(resources, "app.asar");
  await asar.createPackage(archiveInput, archive);
  assert.deepEqual(await verifyProtectedPayload(resources, noVendor), { files: 10, obfuscated: 1 });
  const { auditReleasePayload } = await import("../../../../../scripts/audit-release-payload.mjs");
  assert.equal(auditReleasePayload(path.dirname(resources), { asarModule: asar }).passed, true);
  await fs.writeFile(path.join(resources, "app-dist/entry.js"), original);
  await assert.rejects(verifyProtectedPayload(resources, noVendor), /RELEASE_SOURCE_HASH_MISMATCH/);
  await fs.copyFile(
    path.join(prepared.mappings.find((input) => input.name === "app").staged, "entry.js"),
    path.join(resources, "app-dist/entry.js"),
  );
  await fs.writeFile(path.join(resources, "app-dist/readable-copy.js"), original);
  await assert.rejects(
    verifyProtectedPayload(resources, noVendor),
    /RELEASE_SOURCE_COVERAGE_MISMATCH/,
  );
  await fs.writeFile(path.join(resources, "app-dist/leaked.js.map"), "{}");
  assert.equal(auditReleasePayload(path.dirname(resources), { asarModule: asar }).passed, false);
  assert.ok(
    asar.listPackage(archive).some((name) => name.replaceAll("\\", "/").endsWith(MANIFEST)),
  );
});

test("builder mappings replace raw dist inputs and retain normalized exclusions on repeat preparation", async (t) => {
  const { root, inputs } = await fixture(t);
  const config = load(await fs.readFile(path.join(desktop, "electron-builder.yml"), "utf8"));
  const packager = packagerFor(config);
  const outDir = path.join(desktop, "release");
  const include = createSourceInclusion({ packager, outDir, arch: 1 });
  const stats = await fs.stat(__filename);
  const server = { name: "server", to: "node_modules/@getpaseo/server/dist", location: "archive" };
  assert.equal(
    include(server, "server/features/agent-session/task-budgets/controller.js", stats),
    true,
  );
  assert.equal(include(server, "server/features/pairing/client-identity/testing.js", stats), false);
  assert.equal(include(server, "scripts/dev-runner.js", stats), false);
  const prepared = await prepareProtectedSources({
    desktop: root,
    inputs,
    include: (input, local, stat) => input.location === "resources" || include(input, local, stat),
  });
  assert.ok(
    await fs.stat(path.join(prepared.stage, "private-maps/desktop/dist/entry.js.compiler.map")),
  );
  configureProtectedSources(config, prepared);
  const firstLength = config.files.length;
  configureProtectedSources(config, prepared);
  assert.equal(config.files.length, firstLength);
  const destination = path.join(outDir, "app");
  const main = getMainFileMatchers(
    desktop,
    destination,
    packager.expandMacro,
    config.win,
    packager,
    outDir,
    false,
  );
  assert.equal(main[0].createFilter()(path.join(desktop, "dist/main.js"), stats), false);
  const modules = getNodeModuleFileMatcher(
    desktop,
    destination,
    packager.expandMacro,
    config.win,
    packager.info,
  );
  assert.equal(
    modules.createFilter()(
      path.join(desktop, server.to, "server/features/agent-session/task-budgets/controller.js"),
      stats,
    ),
    false,
  );
  assert.ok(
    main.some(
      (matcher) =>
        matcher.from === prepared.mappings[0].staged &&
        matcher.to === path.join(destination, "dist") &&
        matcher.createFilter()(path.join(matcher.from, "entry.js"), stats),
    ),
  );
  assert.equal(
    config.extraResources.find((input) => input.to === "app-dist").from,
    prepared.mappings.find((input) => input.name === "app").staged,
  );
  assert.equal(config.extraMetadata.ambleSourceProtection, 1);
  assert.equal(config.electronFuses.enableEmbeddedAsarIntegrityValidation, true);
  const secondInclude = createSourceInclusion({ packager, outDir, arch: 1 });
  assert.equal(
    secondInclude(server, "server/features/agent-session/task-budgets/controller.js", stats),
    true,
  );
  assert.equal(
    secondInclude({ name: "desktop", to: "dist", location: "archive" }, "main.js", stats),
    true,
  );
});

test("actual builder packing preserves staged unpack rules and architecture-specific mappings", async (t) => {
  const { root, inputs } = await fixture(t);
  const config = load(await fs.readFile(path.join(desktop, "electron-builder.yml"), "utf8"));
  const packager = packagerFor(config);
  packager.info.getWorkspaceRoot = async () => desktop;
  const first = await buildStage({ packager, electronPlatformName: "win32", arch: 1 }, root);
  const second = await buildStage({ packager, electronPlatformName: "win32", arch: 3 }, root);
  assert.equal(first.mappingRoot, second.mappingRoot);
  assert.notEqual(first.stage, second.stage);
  const prepared = await prepareProtectedSources({ desktop: root, inputs, ...first });
  const samples = [
    ["desktop", "daemon/node-entrypoint-runner.js", "export const runner = 1;"],
    ["server", "server/features/file-previews/image-input/native/helper.node", "native fixture"],
    ["server", "server/utils/native/ProjectJobHost.exe", "native fixture"],
    ["server", "server/terminal/shell-integration/lyre.bash", "echo fixture"],
  ];
  for (const [name, relative, contents] of samples) {
    const file = path.join(prepared.mappings.find((input) => input.name === name).staged, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, contents);
  }
  configureProtectedSources(config, prepared);
  const resources = path.join(root, "builder/resources");
  const destination = path.join(resources, "app");
  const matchers = getFileMatchers(config, "asarUnpack", destination, {
    defaultSrc: desktop,
    macroExpander: packager.expandMacro,
    customBuildOptions: config.win,
    globalOutDir: root,
  });
  const unpackPattern = matchers[0].createFilter();
  const sets = [];
  for (const input of prepared.mappings.filter((entry) => entry.location === "archive")) {
    const files = [],
      metadata = new Map();
    async function walk(dir) {
      for (const item of await fs.readdir(dir, { withFileTypes: true })) {
        const file = path.join(dir, item.name);
        if (item.isDirectory()) await walk(file);
        else {
          files.push(file);
          metadata.set(file, await fs.stat(file));
        }
      }
    }
    await walk(input.staged);
    sets.push({
      src: input.staged,
      destination: path.join(destination, input.to),
      files,
      metadata,
    });
  }
  await new AsarPackager(packager, {
    defaultDestination: destination,
    resourcePath: resources,
    options: { smartUnpack: false },
    unpackPattern,
  }).pack(sets);
  const archive = path.join(resources, "app.asar");
  for (const [name, relative] of samples) {
    const input = prepared.mappings.find((entry) => entry.name === name);
    const archiveName = path.normalize(input.to + "/" + relative);
    assert.equal(asar.statFile(archive, archiveName).unpacked, true);
    assert.ok(await fs.stat(path.join(resources, "app.asar.unpacked", archiveName)));
  }
});

test("normalized release file sets pack protected runtime without private cache, source or QA inputs", async (t) => {
  const { root, inputs } = await fixture(t);
  const config = await getConfig(desktop, path.join(desktop, "electron-builder.updates.cjs"));
  config.files = doMergeConfigs([
    { files: structuredClone(config.files) },
    { files: ["runtime/keep.txt"] },
  ]).files;
  const publicRenderer = config.extraResources.find((entry) => entry.to === "app-dist");
  publicRenderer.from = path.relative(root, inputs.find((entry) => entry.name === "app").from);
  publicRenderer.filter = ["**/*", "!excluded.js"];
  const rootFiles = structuredClone(config.files);
  const packager = packagerFor(config, root);
  packager.info.getWorkspaceRoot = async () => root;
  const put = async (name, contents) => {
    const file = path.join(root, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, contents);
  };
  await put(
    "package.json",
    '{"name":"amble-packaging-fixture","version":"1.0.0","main":"dist/entry.js"}',
  );
  await put("runtime/keep.txt", "explicit public input");
  await put("src/private.ts", "export const internalSource = true;");
  await put("src/window-manager.test.ts", "export const internalTest = true;");
  await put("capture-harness/capture.cjs", "exports.internalCapture = true;");
  await put("e2e/qa-helper.js", "exports.internalQa = true;");
  await put(".cache/other-build/private.js", "exports.internalCache = true;");
  const sourceDesktop = inputs.find((entry) => entry.name === "desktop");
  for (const suffix of ["test", "spec", "e2e"])
    await fs.writeFile(
      path.join(sourceDesktop.from, `excluded.${suffix}.js`),
      "exports.qa = true;",
    );
  await fs.mkdir(path.join(sourceDesktop.from, "daemon"), { recursive: true });
  await fs.writeFile(
    path.join(sourceDesktop.from, "daemon/node-entrypoint-runner.js"),
    "exports.run = () => 1;",
  );
  await fs.cp(sourceDesktop.from, path.join(root, "dist"), { recursive: true });
  await fs.writeFile(
    path.join(inputs.find((entry) => entry.name === "app").from, "excluded.js"),
    "export const excludedRenderer = true;",
  );
  const serverInput = inputs.find((entry) => entry.name === "server");
  const coverageLocal = "server/features/agent-session/safe-rewind/coverage.js";
  const coverageSource = "export class ClaudeRewindCoverage { snapshot() { return 1; } }";
  await fs.mkdir(path.dirname(path.join(serverInput.from, coverageLocal)), { recursive: true });
  await fs.writeFile(path.join(serverInput.from, coverageLocal), coverageSource);
  await fs.writeFile(path.join(serverInput.from, coverageLocal + ".map"), '{"version":3}');
  for (const excluded of ["coverage/qa.js", "__tests__/qa.js", "__fixtures__/qa.js"]) {
    await fs.mkdir(path.dirname(path.join(serverInput.from, excluded)), { recursive: true });
    await fs.writeFile(path.join(serverInput.from, excluded), "export const internalQa = true;");
  }
  const resources = path.join(root, "release/win-unpacked/resources");
  const destination = path.join(resources, "app");
  const outDir = path.join(root, "release");
  const include = createSourceInclusion({ packager, outDir, arch: 1 });
  const prepared = await prepareProtectedSources({ desktop: root, inputs, include });
  configureProtectedSources(config, prepared);
  // This is the same normalized matcher -> AppFileWalker -> AsarPackager path
  // used by the installed producer, rather than a hand-selected list of files.
  const main = getMainFileMatchers(
    root,
    destination,
    packager.expandMacro,
    config.win,
    packager,
    outDir,
    false,
  );
  const sets = await computeFileSets(main, null, packager, false);
  const unpack = getFileMatchers(config, "asarUnpack", destination, {
    defaultSrc: desktop,
    macroExpander: packager.expandMacro,
    customBuildOptions: config.win,
    globalOutDir: outDir,
  })[0].createFilter();
  await new AsarPackager(packager, {
    defaultDestination: destination,
    resourcePath: resources,
    options: { smartUnpack: false },
    unpackPattern: unpack,
  }).pack(sets);
  const { copyFiles } = require("app-builder-lib/out/fileMatcher");
  const extra = getFileMatchers(config, "extraResources", resources, {
    defaultSrc: root,
    macroExpander: packager.expandMacro,
    customBuildOptions: config.win,
    globalOutDir: outDir,
  }).filter((matcher) => matcher.to === path.join(resources, "app-dist"));
  await copyFiles(extra, null, false);
  const archive = path.join(resources, "app.asar");
  const names = asar
    .listPackage(archive)
    .map((name) => name.replaceAll("\\", "/").replace(/^\/+/, ""));
  const privateNames = names.filter((name) =>
    /^(?:\.cache|input|src|capture-harness|e2e)(?:\/|$)|\.(?:map|[cm]?tsx?)$/.test(name),
  );
  assert.deepEqual(
    privateNames,
    [],
    "Builder must not promote a negative-only matcher to the whole project",
  );
  assert.ok(names.includes("package.json"));
  assert.ok(names.includes("runtime/keep.txt"));
  assert.ok(names.includes("dist/entry.js"));
  for (const suffix of ["test", "spec", "e2e"]) {
    assert.equal(names.includes(`dist/excluded.${suffix}.js`), false);
    assert.equal(
      prepared.manifest.entries.some((entry) => entry.path === `dist/excluded.${suffix}.js`),
      false,
    );
  }
  assert.ok(
    names.includes(
      "node_modules/@getpaseo/server/dist/server/features/agent-session/task-budgets/controller.js",
    ),
  );
  const coverageArchivePath = "node_modules/@getpaseo/server/dist/" + coverageLocal;
  assert.ok(names.includes(coverageArchivePath));
  assert.ok(
    prepared.manifest.entries.some(
      (entry) => entry.location === "archive" && entry.path === coverageArchivePath,
    ),
  );
  assert.notEqual(
    asar.extractFile(archive, path.normalize(coverageArchivePath)).toString(),
    coverageSource,
  );
  assert.ok(
    await fs.stat(
      path.join(prepared.stage, "private-maps/server/dist/" + coverageLocal + ".compiler.map"),
    ),
  );
  for (const excluded of ["coverage/qa.js", "__tests__/qa.js", "__fixtures__/qa.js"])
    assert.equal(names.includes("node_modules/@getpaseo/server/dist/" + excluded), false);
  assert.notDeepEqual(
    asar.extractFile(archive, path.normalize("dist/entry.js")),
    await fs.readFile(path.join(sourceDesktop.from, "entry.js")),
  );
  assert.equal(
    asar.statFile(archive, path.normalize("dist/daemon/node-entrypoint-runner.js")).unpacked,
    true,
  );
  assert.ok(
    await fs.stat(path.join(resources, "app.asar.unpacked/dist/daemon/node-entrypoint-runner.js")),
  );
  assert.ok(
    await fs.stat(path.join(prepared.stage, "private-maps/desktop/dist/entry.js.minify.map")),
  );
  assert.ok(
    await fs.stat(path.join(prepared.stage, "private-maps/desktop/dist/entry.js.compiler.map")),
  );
  assert.ok(
    await fs.stat(
      path.join(
        prepared.stage,
        "private-maps/server/dist/server/features/agent-session/task-budgets/controller.js.obfuscate.map",
      ),
    ),
  );
  await assert.rejects(fs.stat(path.join(resources, "app-dist/excluded.js")), /ENOENT/);
  const verified = await verifyProtectedPayload(resources, noVendor);
  assert.equal(verified.files, prepared.manifest.entries.length);
  assert.equal(verified.obfuscated, 1);
  const { auditReleasePayload } = await import("../../../../../scripts/audit-release-payload.mjs");
  assert.equal(auditReleasePayload(path.dirname(resources), { asarModule: asar }).passed, true);
  // Root-scope and node-module exclusions survive repeat configuration without
  // changing the pristine positive/negative filters or making source public.
  const { sourceConfiguration } = require("./index.cjs");
  assert.deepEqual(sourceConfiguration(config).files, rootFiles);
  configureProtectedSources(config, prepared);
  const second = getMainFileMatchers(
    root,
    destination,
    packager.expandMacro,
    config.win,
    packager,
    outDir,
    false,
  );
  const secondSets = await computeFileSets(second, null, packager, false);
  assert.deepEqual(
    secondSets.flatMap((entry) => entry.files),
    sets.flatMap((entry) => entry.files),
  );
  const modules = getNodeModuleFileMatcher(
    root,
    destination,
    packager.expandMacro,
    config.win,
    packager.info,
  ).createFilter();
  const stat = await fs.stat(__filename);
  assert.equal(modules(path.join(root, "node_modules/public-dependency/runtime.js"), stat), true);
  assert.equal(
    modules(path.join(root, "node_modules/public-dependency/runtime.js.map"), stat),
    false,
  );
  assert.equal(
    modules(path.join(root, "node_modules/public-dependency/runtime.test.js"), stat),
    false,
  );
  assert.equal(
    modules(
      path.join(
        root,
        "node_modules/@getpaseo/server/dist/server/features/agent-session/task-budgets/controller.js",
      ),
      stat,
    ),
    false,
  );
});

test("missing obfuscation inputs fail preparation instead of silently shipping an unprotected module", async (t) => {
  const { root, inputs } = await fixture(t);
  await fs.rm(
    path.join(
      inputs.find((input) => input.name === "server").from,
      "server/features/agent-session/task-budgets/controller.js",
    ),
  );
  await assert.rejects(
    prepareProtectedSources({ desktop: root, inputs }),
    /RELEASE_OBFUSCATION_INPUT_MISSING/,
  );
});

test("renderer chunks carry no hoisted name helper that can overwrite a sibling chunk's global", async () => {
  const chunk = "function namedHelper(a){return a+1}\nglobalThis.__chunkProbe=namedHelper;";
  const browser = await transformJavascript(chunk, {
    name: "app-dist/chunk.js",
    platform: "browser",
  });
  // Chunks are separate classic scripts sharing one global scope; a top-level
  // `var n=Object.defineProperty` in one would replace another chunk's helper.
  assert.doesNotMatch(browser.code, /Object\.defineProperty/);
  assert.doesNotMatch(browser.code, /"name"/);
  const node = await transformJavascript(chunk, { name: "server/module.js", platform: "node" });
  assert.match(node.code, /"name"/, "Node modules keep function names");
});

test("pinned Kokoro vendor files ship byte for byte and the release check rejects drift", async (t) => {
  const { createHash } = require("node:crypto");
  const { verifyVendorPins } = require("./index.cjs");
  const { pins } = require("./policy.cjs");
  const kokoro = path.resolve(desktop, "../server/src/server/speech/providers/local/kokoro");
  const cache = path.join(desktop, ".cache");
  await fs.mkdir(cache, { recursive: true });
  const root = await fs.mkdtemp(path.join(cache, "vendor-pin-test-"));
  t.after(async () => {
    asar.uncacheAll();
    await fs.rm(root, { recursive: true, force: true });
  });
  const desktopDist = path.join(root, "desktop-dist");
  const serverDist = path.join(root, "server-dist");
  await fs.mkdir(desktopDist, { recursive: true });
  await fs.writeFile(path.join(desktopDist, "main.js"), "export const value = 1;\n");
  for (const layout of ["server", "src"]) {
    const target = path.join(serverDist, layout, "server/speech/providers/local/kokoro");
    await fs.mkdir(path.join(serverDist, layout), { recursive: true });
    await fs.cp(path.join(kokoro, "vendor"), path.join(target, "vendor"), { recursive: true });
  }
  await fs.writeFile(path.join(serverDist, "index.js"), "export const other = 2;\n");
  await fs.mkdir(path.join(serverDist, "server/features/agent-session/task-budgets"), {
    recursive: true,
  });
  await fs.writeFile(
    path.join(serverDist, "server/features/agent-session/task-budgets/controller.js"),
    "export class TaskBudgetController {}\nexport const readTaskBudgetLimits = () => ({});\nexport const TASK_BUDGET_LABEL = 'x';\n",
  );
  const inputs = [
    { name: "desktop", from: desktopDist, to: "dist", location: "archive", platform: "node" },
    {
      name: "server",
      from: serverDist,
      to: "node_modules/@getpaseo/server/dist",
      location: "archive",
      platform: "node",
    },
  ];
  const prepared = await prepareProtectedSources({ desktop: root, inputs });
  const staged = prepared.mappings.find((input) => input.name === "server").staged;
  for (const layout of ["server", "src"])
    for (const [file, pin] of Object.entries(pins())) {
      const bytes = await fs.readFile(
        path.join(staged, layout, "server/speech/providers/local/kokoro/vendor", file),
      );
      assert.equal(createHash("sha256").update(bytes).digest("hex"), pin, `${layout}/${file}`);
    }
  assert.equal(prepared.manifest.entries.filter((entry) => entry.mode === "verbatim").length, 6);
  const minified = await fs.readFile(path.join(staged, "index.js"), "utf8");
  assert.match(minified, /^\/\/ Modified by Amble for release/);
  // Package it and run the release check.
  const archiveInput = path.join(root, "archive");
  const resources = path.join(root, "payload/resources");
  await fs.mkdir(resources, { recursive: true });
  for (const input of prepared.mappings)
    await fs.cp(input.staged, path.join(archiveInput, input.to), { recursive: true });
  await asar.createPackage(archiveInput, path.join(resources, "app.asar"));
  await fs.mkdir(path.join(resources, "app-dist"), { recursive: true });
  assert.deepEqual(verifyVendorPins(resources), { files: 10 });
  assert.equal((await verifyProtectedPayload(resources)).files, 3);
  // A rewritten vendor file fails the release check.
  const drifted = path.join(
    archiveInput,
    "node_modules/@getpaseo/server/dist/server/server/speech/providers/local/kokoro/vendor/modules/utils.mjs",
  );
  await fs.writeFile(
    drifted,
    "// Modified by Amble for release\n" + (await fs.readFile(drifted, "utf8")),
  );
  asar.uncacheAll();
  await asar.createPackage(archiveInput, path.join(resources, "app.asar"));
  assert.throws(() => verifyVendorPins(resources), /RELEASE_VENDOR_PIN_MISMATCH/);
  await assert.rejects(
    verifyProtectedPayload(resources),
    /RELEASE_(SOURCE_HASH|VENDOR_PIN)_MISMATCH/,
  );
  // A vendor file that differs from its pin cannot even be staged.
  await fs.writeFile(
    path.join(serverDist, "server/server/speech/providers/local/kokoro/vendor/modules/utils.mjs"),
    "export {};\n",
  );
  await assert.rejects(
    prepareProtectedSources({ desktop: root, inputs }),
    /RELEASE_VENDOR_PIN_MISMATCH/,
  );
});
