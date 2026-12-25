const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { createRequire } = require("node:module");
const provider = createRequire(process.env.AMBLE_BUILD_TEST_CLI || __filename);
const { Packager } = provider("app-builder-lib/out/packager");
const { AsarPackager } = provider("app-builder-lib/out/asar/asarUtil");
const { transformFiles } = provider("app-builder-lib/out/util/appFileCopier");
const { createTransformer } = provider("app-builder-lib/out/fileTransformer");
const { CopyFileTransformer } = provider("builder-util");
const asar = createRequire(provider.resolve("app-builder-lib/package.json"))("@electron/asar");
const { configureSourceMapCleanup, createCopyTransformer } = require("./source-maps.cjs");
const policy = require("../../../../../scripts/lib/source-map-policy");
const { scanArchiveEntries } = require("../../../../../scripts/lib/packaged-personal-data.cjs");
const uri =
  "data:application/json;base64," +
  Buffer.from(
    JSON.stringify({
      version: 3,
      sources: ["fixture.js"],
      names: [],
      mappings: "AAAA",
      sourcesContent: ["private fixture"],
    }),
  ).toString("base64");
async function fixture(t) {
  const parent = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(parent, "amble-map-policy-"));
  t.after(async () => {
    asar.uncacheAll();
    assert.equal(path.dirname(await fs.realpath(root)), parent);
    await fs.rm(root, { recursive: true });
  });
  const workspace = path.join(root, "workspace"),
    stage = path.join(workspace, "stage"),
    resources = path.join(root, "resources");
  await fs.mkdir(stage, { recursive: true });
  await fs.mkdir(resources);
  const framework = {};
  const info = Object.assign(Object.create(Packager.prototype), {
    _framework: framework,
    getWorkspaceRoot: async () => workspace,
  });
  const context = { packager: { info, config: {} } };
  const checker = new AsarPackager(context.packager, { resourcePath: resources });
  const state = {
    workspace,
    stages: new Set([stage]),
    evidence: stage,
    guard: checker.protectSystemAndUnsafePaths.bind(checker),
  };
  return { root, workspace, stage, resources, framework, context, state, checker };
}
test("normal factory -> metadata transformer -> ALL actual file sets -> ASAR cleans copy bytes only", async (t) => {
  const f = await fixture(t),
    app = path.join(f.workspace, "app"),
    dep = path.join(app, "node_modules/fixture-dep");
  await fs.mkdir(dep, { recursive: true });
  const generator = 'const marker = "//# sourceMappingURL=data:";';
  const original = "/*! keep legal */\r\nexports.answer = 42;\r\n//# sourceMappingURL=" + uri;
  const files = {
    "package.json": JSON.stringify({
      name: "fixture",
      version: "1.0.0",
      scripts: { test: "private" },
      devDependencies: { fixture: "1" },
    }),
    "main.js": generator,
  };
  const dependency = {
    "package.json": JSON.stringify({
      name: "fixture-dep",
      version: "1.0.0",
      scripts: { test: "private" },
    }),
    "index.js": original,
    "native.node": "native fixture bytes",
  };
  async function set(from, entries, destination) {
    const names = [],
      metadata = new Map();
    for (const [name, bytes] of Object.entries(entries)) {
      const file = path.join(from, name);
      await fs.writeFile(file, bytes);
      names.push(file);
      metadata.set(file, await fs.lstat(file));
    }
    return { src: from, destination, files: names, metadata };
  }
  const destination = path.join(f.resources, "app"),
    sets = [
      await set(app, files, destination),
      await set(dep, dependency, path.join(destination, "node_modules/fixture-dep")),
    ];
  let factoryCalls = 0,
    calls = 0;
  f.framework.createTransformer = function () {
    assert.equal(this, f.framework);
    factoryCalls++;
    return (file) => {
      calls++;
      return file.endsWith("main.js") ? Buffer.from(generator) : null;
    };
  };
  await configureSourceMapCleanup(f.context, { stage: f.stage }, { provider });
  const installed = f.framework.createTransformer;
  await configureSourceMapCleanup(f.context, { stage: f.stage }, { provider });
  assert.equal(f.framework.createTransformer, installed);
  const transformer = createTransformer(app, {}, {}, f.framework.createTransformer());
  for (const fileSet of sets) await transformFiles(transformer, fileSet);
  assert.equal(factoryCalls, 1);
  assert.equal(calls, 3); // two JS and native; package JSON stays in outer cleanup.
  const writer = new AsarPackager(f.context.packager, {
    resourcePath: f.resources,
    defaultDestination: destination,
    options: { smartUnpack: false },
    unpackPattern: (file) => file.endsWith(".node"),
  });
  await writer.pack(sets);
  const archive = path.join(f.resources, "app.asar"),
    read = (name) => asar.extractFile(archive, name.split("/").join(path.sep));
  const copied = read("node_modules/fixture-dep/index.js").toString();
  assert.equal(copied, policy.strip(original, "fixture.js").code);
  assert.ok(copied.includes("/*! keep legal */"));
  assert.equal(read("main.js").toString(), generator);
  assert.equal(await fs.readFile(path.join(dep, "index.js"), "utf8"), original);
  assert.equal(await fs.readFile(path.join(app, "main.js"), "utf8"), generator);
  assert.equal(JSON.parse(read("package.json")).scripts, undefined);
  assert.equal(JSON.parse(read("package.json")).devDependencies, undefined);
  assert.equal(JSON.parse(read("node_modules/fixture-dep/package.json")).scripts, undefined);
  assert.equal(
    asar.statFile(archive, ["node_modules", "fixture-dep", "native.node"].join(path.sep)).unpacked,
    true,
  );
  assert.equal(read("node_modules/fixture-dep/native.node").toString(), "native fixture bytes");
  assert.deepEqual(scanArchiveEntries(archive, asar), []);
});
test("original result types, errors, receiver, opaque/native transforms and factory failures remain", async (t) => {
  const f = await fixture(t),
    file = path.join(f.stage, "script.js");
  await fs.writeFile(file, "const x=1;");
  for (const prior of [null, "const x=2;", Buffer.from("const x=3;")]) {
    const value = await createCopyTransformer(() => Promise.resolve(prior), f.state)(file);
    assert.equal(value, prior);
  }
  const opaque = new CopyFileTransformer(async () => true);
  assert.equal(await createCopyTransformer(() => opaque, f.state)(file), opaque);
  assert.equal(await createCopyTransformer(() => opaque, f.state)("not-read.native"), opaque);
  const error = new Error("original transform");
  await assert.rejects(
    createCopyTransformer(() => {
      throw error;
    }, f.state)(file),
    (value) => value === error,
  );
  f.framework.createTransformer = function () {
    assert.equal(this, f.framework);
    throw error;
  };
  await configureSourceMapCleanup(f.context, { stage: f.stage }, { provider });
  assert.throws(
    () => f.framework.createTransformer(),
    (value) => value === error,
  );
});
test("actual unsafe guard, escaping junction, outside-source and identity drift refuse", async (t) => {
  const f = await fixture(t),
    dep = path.join(f.workspace, "node_modules/dep"),
    outside = path.join(f.root, "outside");
  await fs.mkdir(dep, { recursive: true });
  await fs.mkdir(outside);
  await fs.writeFile(path.join(outside, "outside.js"), "const x=1;");
  await fs.symlink(
    outside,
    path.join(dep, "escape"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await assert.rejects(
    createCopyTransformer(null, f.state)(path.join(dep, "escape/outside.js")),
    /SOURCE_MAP_SOURCE_ESCAPE_DENIED/,
  );
  await assert.rejects(
    createCopyTransformer(null, f.state)(path.join(outside, "outside.js")),
    /SOURCE_MAP_SOURCE_ESCAPE_DENIED/,
  );
  const file = path.join(f.stage, "drift.js");
  await fs.writeFile(file, "const x=1;");
  await assert.rejects(
    createCopyTransformer(async () => {
      await fs.appendFile(file, "\n");
      return null;
    }, f.state)(file),
    /SOURCE_MAP_SOURCE_DRIFT/,
  );
  if (process.platform === "win32")
    await assert.rejects(
      f.checker.protectSystemAndUnsafePaths(process.env.SystemRoot, f.workspace),
      /system or unsafe path/,
    );
  else
    await assert.rejects(
      f.checker.protectSystemAndUnsafePaths("/etc/passwd", f.workspace),
      /system or unsafe path/,
    );
});
test("supported package-root junction remains source-bound and unreadable/missing source refuses", async (t) => {
  const f = await fixture(t),
    donor = path.join(f.root, "donor"),
    modules = path.join(f.workspace, "node_modules");
  await fs.mkdir(donor);
  await fs.mkdir(modules);
  await fs.writeFile(path.join(donor, "index.js"), "const x=1;");
  await fs.symlink(
    donor,
    path.join(modules, "dep"),
    process.platform === "win32" ? "junction" : "dir",
  );
  assert.equal(
    await createCopyTransformer(null, f.state)(path.join(modules, "dep/index.js")),
    null,
  );
  await assert.rejects(createCopyTransformer(null, f.state)(path.join(donor, "missing.js")));
  await fs.writeFile(path.join(donor, "bad.js"), Buffer.from([255]));
  await assert.rejects(createCopyTransformer(null, f.state)(path.join(modules, "dep/bad.js")));
});

test("actual selected-tool copy and ASAR preserve typed491 bytes and legal text", async (t) => {
  const crypto = require("node:crypto");
  const source = path.resolve(
    __dirname,
    "../../../../../scripts/lib/source-map-policy/fixtures/ListMetricsAggregator.js.fixture",
  );
  const expected = "2beec1985f5f18039278a0e4890051d8d23e79cff852d2902e268b596ebe8e06";
  const hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
  const original = await fs.readFile(source);
  assert.equal(hash(original), expected);
  const f = await fixture(t);
  const file = path.join(f.stage, "typed.js");
  await fs.writeFile(file, original);
  const destination = path.join(f.resources, "app");
  const set = {
    src: f.stage,
    destination,
    files: [file],
    metadata: new Map([[file, await fs.lstat(file)]]),
  };
  await configureSourceMapCleanup(f.context, { stage: f.stage }, { provider });
  const transformer = createTransformer(f.stage, {}, {}, f.framework.createTransformer());
  await transformFiles(transformer, set);
  const writer = new AsarPackager(f.context.packager, {
    resourcePath: f.resources,
    defaultDestination: destination,
    options: { smartUnpack: false },
  });
  await writer.pack([set]);
  const archive = path.join(f.resources, "app.asar");
  assert.equal(hash(asar.extractFile(archive, "typed.js")), expected);
  assert.deepEqual(scanArchiveEntries(archive, asar), []);
  assert.equal(hash(await fs.readFile(file)), expected);
  assert.equal(hash(await fs.readFile(source)), expected);
});

test("actual selected-tool copy and ASAR preserve reached typed JSX bytes and licenses", async (t) => {
  const crypto = require("node:crypto");
  const hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
  const f = await fixture(t);
  const destination = path.join(f.resources, "app");
  const files = [],
    metadata = new Map(),
    originals = [];
  for (const [name, expected] of [
    [
      "VirtualizedListCellRenderer",
      "6e3d8ee84c8a5ef07133661193c685f59bb63bbc2b186d98dfbf751b90c69932",
    ],
    ["VirtualizedSectionList", "1ff37966838e5805f59c193adc97160a21e522893aa913d31eb035d80abe4328"],
  ]) {
    const source = path.resolve(
      __dirname,
      "../../../../../scripts/lib/source-map-policy/fixtures",
      name + ".js.fixture",
    );
    const bytes = await fs.readFile(source);
    assert.equal(hash(bytes), expected);
    const file = path.join(f.stage, name + ".js");
    await fs.writeFile(file, bytes);
    files.push(file);
    metadata.set(file, await fs.lstat(file));
    originals.push({ source, file, name: name + ".js", expected });
  }
  const set = { src: f.stage, destination, files, metadata };
  await configureSourceMapCleanup(f.context, { stage: f.stage }, { provider });
  await transformFiles(createTransformer(f.stage, {}, {}, f.framework.createTransformer()), set);
  await new AsarPackager(f.context.packager, {
    resourcePath: f.resources,
    defaultDestination: destination,
    options: { smartUnpack: false },
  }).pack([set]);
  const archive = path.join(f.resources, "app.asar");
  for (const original of originals) {
    assert.equal(hash(asar.extractFile(archive, original.name)), original.expected);
    assert.equal(hash(await fs.readFile(original.file)), original.expected);
    assert.equal(hash(await fs.readFile(original.source)), original.expected);
  }
  assert.deepEqual(scanArchiveEntries(archive, asar), []);
});

test("strict Flow/JSX backend preserves all exact ten reached files through actual guarded copy and ASAR", async (t) => {
  const crypto = require("node:crypto");
  const hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
  const fixtures = require("../../../../../scripts/lib/source-map-policy/fixtures/hermes/exact10.json");
  const f = await fixture(t),
    files = [],
    metadata = new Map();
  const destination = path.join(f.resources, "app");
  for (const [name, expected] of Object.entries(fixtures)) {
    const source = path.resolve(
      __dirname,
      "../../../../../scripts/lib/source-map-policy/fixtures/hermes",
      name,
    );
    const original = await fs.readFile(source);
    assert.equal(hash(original), expected);
    const file = path.join(f.stage, name.replace(/\.fixture$/, ""));
    await fs.writeFile(file, original);
    files.push(file);
    metadata.set(file, await fs.lstat(file));
  }
  const set = { src: f.stage, destination, files, metadata };
  await configureSourceMapCleanup(f.context, { stage: f.stage }, { provider });
  await transformFiles(createTransformer(f.stage, {}, {}, f.framework.createTransformer()), set);
  await new AsarPackager(f.context.packager, {
    resourcePath: f.resources,
    defaultDestination: destination,
    options: { smartUnpack: false },
  }).pack([set]);
  const archive = path.join(f.resources, "app.asar");
  for (const [name, expected] of Object.entries(fixtures)) {
    assert.equal(hash(asar.extractFile(archive, name.replace(/\.fixture$/, ""))), expected);
    assert.equal(
      hash(await fs.readFile(path.join(f.stage, name.replace(/\.fixture$/, "")))),
      expected,
    );
  }
  assert.deepEqual(scanArchiveEntries(archive, asar), []);
});
