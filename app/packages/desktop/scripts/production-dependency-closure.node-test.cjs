const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(
  process.env.AMBLE_TEST_COLLECTOR_SOURCE ||
    require.resolve("app-builder-lib/out/util/appFileCopier"),
  "utf8",
);

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "amble-collector-"));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const packages = new Map();
  const pkg = (name, version, dependencies = {}, optionalDependencies = {}) => {
    const dir = path.join(root, String(packages.size));
    fs.mkdirSync(dir);
    const value = { name, version, dependencies, optionalDependencies };
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(value));
    fs.writeFileSync(path.join(dir, "index.js"), "// disposable metadata fixture\n");
    const node = { name, version, dir };
    packages.set(`${name}@${version}`, { value, node });
    return node;
  };
  const app = pkg("fixture-app", "1.0.0", { logger: "1.0.0" });
  const logger = pkg("logger", "1.0.0", { utility: "1.0.0" });
  const utility = pkg("utility", "1.0.0");
  const link = (issuer, name, target) => {
    const file = path.join(issuer.dir, "node_modules", name);
    try {
      fs.lstatSync(file);
      return;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.symlinkSync(target.dir, file, "junction");
  };
  const state = (forest = [logger, utility]) => {
    for (const { value, node } of packages.values()) {
      for (const [name, version] of Object.entries({
        ...value.dependencies,
        ...value.optionalDependencies,
        ...value.peerDependencies,
      })) {
        const target = packages.get(`${name}@${version}`);
        if (target) link(node, name, target.node);
      }
    }
    const graph = { "fixture-app": { dependencies: ["logger@1.0.0"] } };
    const all = new Map();
    for (const [id, record] of packages) {
      all.set(id, { ...record.value, path: record.node.dir });
      graph[id] = {
        dependencies: Object.keys(record.value.dependencies).map(
          (name) => `${name}@${record.value.dependencies[name]}`,
        ),
      };
    }
    return { productionGraph: graph, allDependencies: all, forest };
  };
  const rewrite = (node, value) => {
    const record = packages.get(`${node.name}@${node.version}`);
    Object.assign(record.value, value);
    fs.writeFileSync(path.join(node.dir, "package.json"), JSON.stringify(record.value));
  };
  return { root, app, logger, utility, pkg, state, rewrite, link };
}

function actualFileCopySelection(f, normal, traversal) {
  const calls = [],
    copied = [];
  const log = { info() {}, warn() {}, debug() {}, filePath: (p) => p };
  const collector = (pm) => {
    calls.push(pm);
    const selected = pm === "traversal" ? traversal : normal;
    if (selected instanceof Error) throw selected;
    return {
      ...selected,
      parseNameVersion(id) {
        const at = id.lastIndexOf("@");
        return { name: id.slice(0, at), version: id.slice(at + 1) };
      },
      async getNodeModules() {
        return { nodeModules: selected.forest, logSummary: selected.logSummary || {} };
      },
    };
  };
  function FileMatcher(from, to) {
    return { from, to };
  }
  class CopyHelper {
    constructor(matcher) {
      this.matcher = matcher;
      this.metadata = new Map();
    }
    async collectNodeModules(dep) {
      copied.push(`${dep.name}@${dep.version}`);
      return [path.join(dep.dir, "index.js")];
    }
  }
  const dependencies = {
    "builder-util": { log, isEmptyOrSpaces: (s) => !s || !s.trim() },
    "fs-extra": {
      readJson: async (p) => JSON.parse(fs.readFileSync(p, "utf8")),
      realpath: async (p) => fs.realpathSync(p),
      lstat: (p) => fs.promises.lstat(p),
    },
    "node:module": require("node:module"),
    "fs/promises": {},
    path,
    "tiny-async-pool": {},
    "../asar/unpackDetector": {},
    "../core": { Platform: { WINDOWS: "windows" } },
    "../fileMatcher": { FileMatcher, excludedExts: "d.ts" },
    "../fileTransformer": {},
    "../node-module-collector": {
      PM: { TRAVERSAL: "traversal" },
      getCollectorByPackageManager: collector,
    },
    "../node-module-collector/moduleManager": { logMessageLevelByKey: {} },
    "./AppFileWalker": {},
    "./NodeModuleCopyHelper": { NodeModuleCopyHelper: CopyHelper },
  };
  const context = {
    exports: {},
    require(name) {
      assert.ok(Object.hasOwn(dependencies, name), `unexpected module ${name}`);
      return dependencies[name];
    },
  };
  // Run the entire actual appFileCopier body. Only external effects/collectors are fixtures.
  vm.runInNewContext(source, context, { filename: "actual-appFileCopier.js" });
  const platformPackager = {
    platform: "windows",
    config: {},
    info: {
      appDir: f.app.dir,
      projectDir: f.app.dir,
      tempDirManager: {},
      nodePackageName: "fixture-app",
      originalMetadata: JSON.parse(fs.readFileSync(path.join(f.app.dir, "package.json"), "utf8")),
      config: {},
      getWorkspaceRoot: async () => f.app.dir,
      getPackageManager: async () => "npm",
    },
  };
  const run = () =>
    context.exports.computeNodeModuleFileSets(platformPackager, {
      to: path.join(f.root, "output"),
      patterns: [],
      macroExpander: (s) => s,
    });
  return { run, calls, copied };
}

test("partial nonempty production graph uses traversal before any file-copy selection", async (t) => {
  const f = fixture(t),
    partial = f.state([f.logger]);
  partial.productionGraph["logger@1.0.0"].dependencies = ["utility@undefined"];
  partial.allDependencies.delete("utility@1.0.0");
  partial.allDependencies.set("utility@undefined", { name: "utility" });
  const actual = actualFileCopySelection(f, partial, f.state());
  const sets = await actual.run();
  assert.deepEqual(actual.calls, ["npm", "traversal"]);
  assert.deepEqual(actual.copied, ["logger@1.0.0", "utility@1.0.0"]);
  assert.equal(sets.length, 2);
});

test("complete normal graph retains the normal fast path", async (t) => {
  const f = fixture(t),
    actual = actualFileCopySelection(f, f.state(), new Error("must not fallback"));
  await actual.run();
  assert.deepEqual(actual.calls, ["npm"]);
});

test("unresolved duplicate with no warning is not accepted as a complete graph", async (t) => {
  const f = fixture(t),
    partial = f.state([f.logger]);
  partial.productionGraph["logger@1.0.0"].dependencies = [];
  const actual = actualFileCopySelection(f, partial, f.state());
  await actual.run();
  assert.deepEqual(actual.calls, ["npm", "traversal"]);
});

test("multiversion placement preserves each issuer's exact graph version", async (t) => {
  const f = fixture(t),
    other = f.pkg("other", "1.0.0", { utility: "2.0.0" });
  const second = f.pkg("utility", "2.0.0");
  f.rewrite(f.app, { dependencies: { logger: "1.0.0", other: "1.0.0" } });
  const forest = [{ ...f.logger, dependencies: [f.utility] }, other, second];
  const state = f.state(forest);
  state.productionGraph["fixture-app"].dependencies.push("other@1.0.0");
  const actual = actualFileCopySelection(f, state, new Error("must not fallback"));
  const sets = await actual.run();
  assert.deepEqual(actual.calls, ["npm"]);
  assert.ok(
    sets.some(
      (s) => s.destination === path.join(f.root, "output/node_modules/logger/node_modules/utility"),
    ),
  );
  assert.ok(sets.some((s) => s.destination === path.join(f.root, "output/node_modules/utility")));
});

test("wrong hoisted version triggers traversal instead of copying invalid placement", async (t) => {
  const f = fixture(t),
    wrong = f.pkg("utility", "2.0.0"),
    partial = f.state([f.logger, wrong]);
  const actual = actualFileCopySelection(f, partial, f.state());
  await actual.run();
  assert.deepEqual(actual.calls, ["npm", "traversal"]);
});

test("missing required traversal closure fails before any file-copy selection", async (t) => {
  const f = fixture(t),
    partial = f.state([f.logger]);
  const actual = actualFileCopySelection(f, partial, partial);
  await assert.rejects(actual.run(), /Incomplete production dependency collection/);
  assert.deepEqual(actual.copied, []);
});

test("a required graph path that does not exist cannot authorize file copying", async (t) => {
  const f = fixture(t),
    partial = f.state();
  partial.allDependencies.set("utility@1.0.0", {
    version: "1.0.0",
    path: path.join(f.root, "missing"),
  });
  const actual = actualFileCopySelection(f, partial, f.state());
  await actual.run();
  assert.deepEqual(actual.calls, ["npm", "traversal"]);
});

test("normal traversal required-dependency failure is propagated without copying", async (t) => {
  const f = fixture(t),
    actual = actualFileCopySelection(
      f,
      f.state([f.logger]),
      new Error("Production dependency utility not found"),
    );
  await assert.rejects(actual.run(), /Production dependency utility not found/);
  assert.deepEqual(actual.copied, []);
});

test("explicit absent optional platform dependency and unrelated warnings retain normal selection", async (t) => {
  const f = fixture(t);
  f.rewrite(f.logger, { optionalDependencies: { "platform-only": "1.0.0" } });
  const state = f.state();
  state.productionGraph["logger@1.0.0"].dependencies.push("platform-only@undefined");
  state.logSummary = {
    "cannot find path for dependency": ["platform-only@undefined"],
    "collector stderr output": ["unrelated warning"],
  };
  const actual = actualFileCopySelection(f, state, new Error("must not fallback"));
  await actual.run();
  assert.deepEqual(actual.calls, ["npm"]);
});

test("a required peer absent from graph and forest forces complete traversal", async (t) => {
  const f = fixture(t),
    peer = f.pkg("peer-api", "1.0.0");
  f.rewrite(f.logger, { peerDependencies: { "peer-api": "1.0.0" } });
  const partial = f.state(),
    complete = f.state([f.logger, f.utility, peer]);
  const actual = actualFileCopySelection(f, partial, complete);
  await actual.run();
  assert.deepEqual(actual.calls, ["npm", "traversal"]);
  assert.ok(actual.copied.includes("peer-api@1.0.0"));
});

test("missing required peer in both results refuses all file copying", async (t) => {
  const f = fixture(t);
  f.rewrite(f.logger, { peerDependencies: { "peer-api": "1.0.0" } });
  const actual = actualFileCopySelection(f, f.state(), f.state());
  await assert.rejects(actual.run(), /missing required production peer placement/);
  assert.deepEqual(actual.copied, []);
});

test("present peer has the exact issuer source identity and keeps the fast path", async (t) => {
  const f = fixture(t),
    peer = f.pkg("peer-api", "1.0.0");
  f.rewrite(f.logger, { peerDependencies: { "peer-api": "1.0.0" } });
  const actual = actualFileCopySelection(
    f,
    f.state([f.logger, f.utility, peer]),
    new Error("must not fallback"),
  );
  await actual.run();
  assert.deepEqual(actual.calls, ["npm"]);
});

test("same-version peer at a different source identity is refused", async (t) => {
  const f = fixture(t),
    first = f.pkg("peer-api", "1.0.0");
  const secondDir = path.join(f.root, "other-peer");
  fs.mkdirSync(secondDir);
  fs.writeFileSync(
    path.join(secondDir, "package.json"),
    JSON.stringify({ name: "peer-api", version: "1.0.0" }),
  );
  f.rewrite(f.logger, { peerDependencies: { "peer-api": "1.0.0" } });
  f.link(f.logger, "peer-api", { dir: secondDir });
  const bad = f.state([f.logger, f.utility, first]);
  const actual = actualFileCopySelection(f, bad, bad);
  await assert.rejects(actual.run(), /peer source identity does not match/);
  assert.deepEqual(actual.copied, []);
});

test("only an explicitly optional peer may be absent", async (t) => {
  const f = fixture(t);
  f.rewrite(f.logger, {
    peerDependencies: { "platform-peer": "1.0.0" },
    peerDependenciesMeta: { "platform-peer": { optional: true } },
  });
  const actual = actualFileCopySelection(f, f.state(), new Error("must not fallback"));
  await actual.run();
  assert.deepEqual(actual.calls, ["npm"]);
});

test("present optional peer still requires issuer source identity", async (t) => {
  const f = fixture(t),
    peer = f.pkg("peer-api", "1.0.0");
  f.rewrite(f.logger, {
    peerDependencies: { "peer-api": "1.0.0" },
    peerDependenciesMeta: { "peer-api": { optional: true } },
  });
  const actual = actualFileCopySelection(
    f,
    f.state([f.logger, f.utility, peer]),
    new Error("must not fallback"),
  );
  await actual.run();
  assert.deepEqual(actual.calls, ["npm"]);
});

test("proven exported self and application-base references survive omitted graph edges", async (t) => {
  const f = fixture(t);
  f.rewrite(f.app, {
    dependencies: { logger: "1.0.0", "fixture-app": "1.0.0" },
    exports: { ".": "./index.js" },
  });
  f.rewrite(f.logger, {
    dependencies: { utility: "1.0.0", logger: "1.0.0" },
    exports: { ".": "./index.js" },
  });
  const state = f.state();
  state.productionGraph["logger@1.0.0"].dependencies = ["utility@1.0.0"];
  const actual = actualFileCopySelection(f, state, new Error("must not fallback"));
  await actual.run();
  assert.deepEqual(actual.calls, ["npm"]);
});

test("a name-only self match without surviving Node self resolution is not a waiver", async (t) => {
  const f = fixture(t);
  f.rewrite(f.logger, { dependencies: { utility: "1.0.0", logger: "1.0.0" } });
  const state = f.state();
  state.productionGraph["logger@1.0.0"].dependencies = ["utility@1.0.0"];
  const actual = actualFileCopySelection(f, state, state);
  await assert.rejects(actual.run(), /unresolved required production graph/);
  assert.deepEqual(actual.copied, []);
});

const traversalSource = fs.readFileSync(
  process.env.AMBLE_TEST_TRAVERSAL_SOURCE ||
    require.resolve("app-builder-lib/out/node-module-collector/traversalNodeModulesCollector"),
  "utf8",
);
function actualTraversal(f) {
  class Base {
    constructor() {
      this.rootDir = f.app.dir;
      this.productionGraph = {};
      this.cache = {
        exists: new Proxy({}, { get: (_, p) => Promise.resolve(fs.existsSync(p)) }),
        realPath: new Proxy({}, { get: (_, p) => Promise.resolve(fs.realpathSync(p)) }),
        json: new Proxy(
          {},
          { get: (_, p) => Promise.resolve(JSON.parse(fs.readFileSync(p, "utf8"))) },
        ),
        locatePackageVersion: ({ parentDir, pkgName }) =>
          this.locatePackageWithVersion({ name: pkgName, path: parentDir }),
        semverSatisfies: (version, range) => require("semver").satisfies(version, range),
        logSummary: { self: [], optional: [], override: [] },
      };
    }
    async locatePackageWithVersion({ name, path: from }) {
      for (const base of require("node:module")
        .createRequire(path.join(from, "package.json"))
        .resolve.paths(name) || []) {
        try {
          const file = path.join(base, name, "package.json");
          return {
            packageDir: fs.realpathSync(path.dirname(file)),
            packageJson: JSON.parse(fs.readFileSync(file, "utf8")),
          };
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
        }
      }
      return null;
    }
  }
  const dependencies = {
    "builder-util": { log: { info() {}, debug() {}, error() {} } },
    path,
    "fs-extra": { realpath: async (p) => fs.realpathSync(p) },
    "./moduleManager": {
      LogMessageByKey: {
        PKG_SELF_REF: "self",
        PKG_OPTIONAL_NOT_INSTALLED: "optional",
        PKG_VERSION_OVERRIDDEN: "override",
      },
    },
    "./nodeModulesCollector": { NodeModulesCollector: Base },
    "./packageManager.js": { PM: { TRAVERSAL: "traversal" } },
  };
  const context = {
    exports: {},
    require(name) {
      assert.ok(Object.hasOwn(dependencies, name), `unexpected traversal module ${name}`);
      return dependencies[name];
    },
  };
  vm.runInNewContext(traversalSource, context, {
    filename: "actual-traversalNodeModulesCollector.js",
  });
  return new context.exports.TraversalNodeModulesCollector();
}

test("actual traversal includes a required peer reached by no ordinary dependency", async (t) => {
  const f = fixture(t),
    peer = f.pkg("peer-api", "1.0.0");
  f.rewrite(f.logger, { peerDependencies: { "peer-api": "1.0.0" } });
  f.state();
  const tree = await actualTraversal(f).buildNodeModulesTreeManually(f.app.dir);
  assert.equal(tree.dependencies.logger.dependencies["peer-api"].path, fs.realpathSync(peer.dir));
  assert.equal(tree.dependencies.logger.dependencies["peer-api"].version, "1.0.0");
});

test("actual traversal rejects a missing required peer without an optional waiver", async (t) => {
  const f = fixture(t);
  f.rewrite(f.logger, { peerDependencies: { "peer-api": "1.0.0" } });
  f.state();
  await assert.rejects(
    actualTraversal(f).buildNodeModulesTreeManually(f.app.dir),
    /Production peer dependency peer-api@1.0.0 not found/,
  );
});

test("actual traversal retains explicit absent optional peer behavior", async (t) => {
  const f = fixture(t);
  f.rewrite(f.logger, {
    peerDependencies: { "platform-peer": "1.0.0" },
    peerDependenciesMeta: { "platform-peer": { optional: true } },
  });
  f.state();
  const tree = await actualTraversal(f).buildNodeModulesTreeManually(f.app.dir);
  assert.deepEqual(Object.keys(tree.dependencies.logger.dependencies), ["utility"]);
});

test("an optional peer that is present cannot evade source-identity validation", async (t) => {
  const f = fixture(t),
    peer = f.pkg("peer-api", "1.0.0"),
    other = path.join(f.root, "optional-peer-other");
  fs.mkdirSync(other);
  fs.writeFileSync(
    path.join(other, "package.json"),
    JSON.stringify({ name: "peer-api", version: "1.0.0" }),
  );
  f.rewrite(f.logger, {
    peerDependencies: { "peer-api": "1.0.0" },
    peerDependenciesMeta: { "peer-api": { optional: true } },
  });
  f.link(f.logger, "peer-api", { dir: other });
  const state = f.state([f.logger, f.utility, peer]);
  const actual = actualFileCopySelection(f, state, state);
  await assert.rejects(actual.run(), /peer source identity does not match/);
  assert.deepEqual(actual.copied, []);
});

// Load full existing collector/traversal/copier bodies. The normal factory, hoister,
// metadata resolver, FileMatcher and NodeModuleCopyHelper remain actual tool code.
// Only source selection points at reviewed previews before private preparation.
function normalSourceQualifiedSelection(f) {
  const { createRequire } = require("node:module");
  const copierOrigin = require.resolve("app-builder-lib/out/util/appFileCopier");
  const baseOrigin =
    require.resolve("app-builder-lib/out/node-module-collector/nodeModulesCollector");
  const traversalOrigin =
    require.resolve("app-builder-lib/out/node-module-collector/traversalNodeModulesCollector");
  const factoryOrigin = require.resolve("app-builder-lib/out/node-module-collector");
  const load = (text, origin, selected = {}) => {
    const natural = createRequire(origin);
    const context = {
      exports: {},
      process,
      Buffer,
      console,
      require: (name) => (Object.hasOwn(selected, name) ? selected[name] : natural(name)),
    };
    vm.runInNewContext(text, context, { filename: origin });
    return context.exports;
  };
  const hoistOrigin = require.resolve("app-builder-lib/out/node-module-collector/hoist");
  const hoister = load(
    fs.readFileSync(process.env.AMBLE_TEST_HOIST_SOURCE || hoistOrigin, "utf8"),
    hoistOrigin,
  );
  const base = load(
    fs.readFileSync(process.env.AMBLE_TEST_NODE_MODULES_COLLECTOR_SOURCE || baseOrigin, "utf8"),
    baseOrigin,
    { "./hoist": hoister },
  );
  const traversal = load(traversalSource, traversalOrigin, { "./nodeModulesCollector": base });
  const factory = load(fs.readFileSync(factoryOrigin, "utf8"), factoryOrigin, {
    "./traversalNodeModulesCollector": traversal,
  });
  const copier = load(source, copierOrigin, { "../node-module-collector": factory });
  const natural = createRequire(copierOrigin);
  const { FileMatcher } = natural("../fileMatcher");
  const { Platform } = natural("../core");
  const info = {
    appDir: f.app.dir,
    projectDir: f.app.dir,
    nodePackageName: "fixture-app",
    originalMetadata: JSON.parse(fs.readFileSync(path.join(f.app.dir, "package.json"), "utf8")),
    config: {},
    appInfo: { type: "commonjs" },
    tempDirManager: {
      getTempFile() {
        throw Error("FIXTURE_MUST_NOT_START_PACKAGE_MANAGER");
      },
    },
    getWorkspaceRoot: async () => f.app.dir,
    getPackageManager: async () => factory.PM.TRAVERSAL,
  };
  const matcher = new FileMatcher(f.app.dir, path.join(f.root, "selection-only"), (s) => s, [
    "**/*",
  ]);
  return () =>
    copier.computeNodeModuleFileSets({ platform: Platform.WINDOWS, config: {}, info }, matcher);
}

function sameVersionPeerContexts(f, aliasOnly = false) {
  const write = (dir, name, value) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({ name, version: "1.0.0", ...value }),
    );
    fs.writeFileSync(path.join(dir, "index.js"), "// actual selection metadata fixture\n");
    return { name, version: "1.0.0", dir };
  };
  const first = write(path.join(f.root, "source-one"), "peer-api", {});
  const second = aliasOnly ? first : write(path.join(f.root, "source-two"), "peer-api", {});
  const hostA = write(path.join(f.root, "host-a"), "host-a", {
    peerDependencies: { "peer-api": "1.0.0" },
  });
  const hostB = write(path.join(f.root, "host-b"), "host-b", {
    peerDependencies: { "peer-api": "1.0.0" },
  });
  f.rewrite(f.app, { dependencies: { "host-a": "1.0.0", "host-b": "1.0.0", "peer-api": "1.0.0" } });
  f.link(f.app, "host-a", hostA);
  f.link(f.app, "host-b", hostB);
  f.link(f.app, "peer-api", first);
  f.link(hostA, "peer-api", first);
  f.link(hostB, "peer-api", second);
  return { first, second };
}

function selectedSource(sets, f, issuer, name) {
  const root = path.join(f.root, "selection-only");
  const placements = new Map(
    sets.map((row) => [path.relative(root, row.destination).split(path.sep).join("/"), row]),
  );
  let from = `node_modules/${issuer}`;
  for (;;) {
    const found = placements.get(path.posix.join(from, "node_modules", name));
    if (found) return fs.realpathSync(found.src);
    if (!from) return null;
    const parent = path.posix.dirname(from);
    from = parent === "." ? "" : parent;
  }
}

test("normal selection resolves npm buffer below Darwin dmg-license and crc despite the Node built-in", async (t) => {
  const f = fixture(t);
  const license = f.pkg("dmg-license", "1.0.11", { crc: "3.8.0" });
  const crc = f.pkg("crc", "3.8.0", { buffer: "^5.1.0" });
  const nestedBuffer = f.pkg("buffer", "5.7.1");
  const rootBuffer = f.pkg("buffer", "6.0.3");
  f.rewrite(f.app, {
    dependencies: { buffer: "6.0.3" },
    optionalDependencies: { "dmg-license": "1.0.11" },
  });
  f.link(f.app, "dmg-license", license);
  f.link(f.app, "buffer", rootBuffer);
  f.link(license, "crc", crc);
  f.link(crc, "buffer", nestedBuffer);
  const issuer = require("node:module").createRequire(path.join(crc.dir, "package.json"));
  assert.equal(issuer.resolve.paths("buffer"), null);
  assert.ok(issuer.resolve.paths("buffer/").length > 0);
  const sets = await normalSourceQualifiedSelection(f)();
  const crcPlacement = sets.find((row) => fs.realpathSync(row.src) === fs.realpathSync(crc.dir));
  assert.ok(crcPlacement, "crc must survive the production closure");
  const issuerPlacement = path
    .relative(path.join(f.root, "selection-only"), crcPlacement.destination)
    .split(path.sep)
    .join("/")
    .replace(/^node_modules\//, "");
  assert.equal(
    selectedSource(sets, f, issuerPlacement, "buffer"),
    fs.realpathSync(nestedBuffer.dir),
  );
  assert.ok(sets.some((row) => fs.realpathSync(row.src) === fs.realpathSync(rootBuffer.dir)));
});

test("source-qualified normal traversal and hoister preserve distinct same-version peer sources", async (t) => {
  const f = fixture(t),
    { first, second } = sameVersionPeerContexts(f);
  assert.notEqual(fs.realpathSync(first.dir), fs.realpathSync(second.dir));
  const sets = await normalSourceQualifiedSelection(f)();
  assert.equal(selectedSource(sets, f, "host-a", "peer-api"), fs.realpathSync(first.dir));
  assert.equal(selectedSource(sets, f, "host-b", "peer-api"), fs.realpathSync(second.dir));
  const peers = sets.filter(
    (row) => JSON.parse(fs.readFileSync(path.join(row.src, "package.json"))).name === "peer-api",
  );
  assert.equal(new Set(peers.map((row) => fs.realpathSync(row.src))).size, 2);
  for (const row of sets) {
    assert.ok(row.files.includes(path.join(row.src, "package.json")));
    assert.ok(row.files.includes(path.join(row.src, "index.js")));
    assert.equal(JSON.parse(fs.readFileSync(path.join(row.src, "package.json"))).version, "1.0.0");
  }
  assert.equal(fs.existsSync(path.join(f.root, "selection-only")), false);
});

test("normal source-qualified selection coalesces canonical aliases without changing peer identity", async (t) => {
  const f = fixture(t),
    { first, second } = sameVersionPeerContexts(f, true);
  assert.equal(fs.realpathSync(first.dir), fs.realpathSync(second.dir));
  const sets = await normalSourceQualifiedSelection(f)();
  assert.equal(selectedSource(sets, f, "host-a", "peer-api"), fs.realpathSync(first.dir));
  assert.equal(selectedSource(sets, f, "host-b", "peer-api"), fs.realpathSync(first.dir));
  const peers = sets.filter(
    (row) => JSON.parse(fs.readFileSync(path.join(row.src, "package.json"))).name === "peer-api",
  );
  assert.equal(new Set(peers.map((row) => fs.realpathSync(row.src))).size, 1);
  assert.equal(fs.existsSync(path.join(f.root, "selection-only")), false);
});

function optionalPeerContexts(f, localVersion) {
  const write = (name, version, folder, extra = {}) => {
    const dir = path.join(f.root, folder);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name, version, ...extra }));
    fs.writeFileSync(path.join(dir, "index.js"), "// optional peer selection fixture\n");
    return { name, version, dir };
  };
  const rootPeer = write("peer-api", "2.0.0", "root-peer");
  const localPeer = write("peer-api", localVersion, "local-peer");
  const host = write("optional-host", "1.0.0", "optional-host", {
    peerDependencies: { "peer-api": "^1.0.0 || ^2.0.0" },
    peerDependenciesMeta: { "peer-api": { optional: true } },
  });
  f.rewrite(f.app, { dependencies: { "optional-host": "1.0.0", "peer-api": "2.0.0" } });
  f.link(f.app, "optional-host", host);
  f.link(f.app, "peer-api", rootPeer);
  f.link(host, "peer-api", localPeer);
  return { rootPeer, localPeer };
}

test("normal traversal materializes the present optional peer's distinct source and version", async (t) => {
  const f = fixture(t),
    { rootPeer, localPeer } = optionalPeerContexts(f, "1.0.0");
  const sets = await normalSourceQualifiedSelection(f)();
  assert.equal(
    selectedSource(sets, f, "optional-host", "peer-api"),
    fs.realpathSync(localPeer.dir),
  );
  assert.notEqual(fs.realpathSync(rootPeer.dir), fs.realpathSync(localPeer.dir));
  const selected = sets.find((row) => fs.realpathSync(row.src) === fs.realpathSync(localPeer.dir));
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(selected.src, "package.json"))).version,
    "1.0.0",
  );
  assert.ok(selected.files.includes(path.join(selected.src, "index.js")));
  assert.equal(fs.existsSync(path.join(f.root, "selection-only")), false);
});

test("normal traversal preserves distinct same-version optional peer source identities", async (t) => {
  const f = fixture(t),
    { rootPeer, localPeer } = optionalPeerContexts(f, "2.0.0");
  const sets = await normalSourceQualifiedSelection(f)();
  assert.equal(
    selectedSource(sets, f, "optional-host", "peer-api"),
    fs.realpathSync(localPeer.dir),
  );
  assert.notEqual(fs.realpathSync(rootPeer.dir), fs.realpathSync(localPeer.dir));
  assert.ok(sets.some((row) => fs.realpathSync(row.src) === fs.realpathSync(rootPeer.dir)));
  assert.equal(fs.existsSync(path.join(f.root, "selection-only")), false);
});

test("normal optional peer absence does not borrow an unrelated downward-only peer", async (t) => {
  const f = fixture(t),
    sibling = f.pkg("sibling", "1.0.0", { "peer-api": "1.0.0" }),
    peer = f.pkg("peer-api", "1.0.0");
  f.rewrite(f.logger, {
    peerDependencies: { "peer-api": "1.0.0" },
    peerDependenciesMeta: { "peer-api": { optional: true } },
  });
  f.rewrite(f.app, { dependencies: { logger: "1.0.0" } });
  f.link(f.app, "logger", f.logger);
  f.link(f.logger, "utility", f.utility);
  f.link(sibling, "peer-api", peer);
  // The downward locator can see this sibling copy. Node's issuer-upward lookup cannot.
  f.link(f.logger, "unrelated-sibling", sibling);
  const sets = await normalSourceQualifiedSelection(f)();
  assert.equal(selectedSource(sets, f, "logger", "peer-api"), null);
  assert.equal(
    sets.some((row) => fs.realpathSync(row.src) === fs.realpathSync(peer.dir)),
    false,
  );
  const { createRequire } = require("node:module");
  const origin =
    require.resolve("app-builder-lib/out/node-module-collector/traversalNodeModulesCollector");
  const natural = createRequire(origin),
    context = { exports: {}, require: natural };
  const baseOrigin =
    require.resolve("app-builder-lib/out/node-module-collector/nodeModulesCollector");
  const baseContext = { exports: {}, require: createRequire(baseOrigin) };
  vm.runInNewContext(
    fs.readFileSync(process.env.AMBLE_TEST_NODE_MODULES_COLLECTOR_SOURCE || baseOrigin, "utf8"),
    baseContext,
  );
  context.require = (name) =>
    name === "./nodeModulesCollector" ? baseContext.exports : natural(name);
  vm.runInNewContext(traversalSource, context);
  const tree = await new context.exports.TraversalNodeModulesCollector(
    f.app.dir,
    {},
  ).buildNodeModulesTreeManually(f.app.dir);
  assert.equal(tree.dependencies.logger.optionalDependencies, undefined);
  assert.deepEqual(Object.keys(tree.dependencies.logger.dependencies), ["utility"]);
  assert.equal(fs.existsSync(path.join(f.root, "selection-only")), false);
});

test("normal ordinary selection keeps the nearest installed override before a matching ancestor", async (t) => {
  const f = fixture(t),
    ancestor = f.utility,
    nearest = f.pkg("utility", "2.0.0");
  f.rewrite(f.app, { dependencies: { logger: "1.0.0", utility: "1.0.0" } });
  f.rewrite(f.logger, { dependencies: { utility: "^1.0.0" } });
  f.link(f.app, "logger", f.logger);
  f.link(f.app, "utility", ancestor);
  f.link(f.logger, "utility", nearest);
  // A physically reachable matching ancestor must not displace the nearer override.
  f.link({ dir: f.root }, "utility", ancestor);
  const sets = await normalSourceQualifiedSelection(f)();
  assert.equal(selectedSource(sets, f, "logger", "utility"), fs.realpathSync(nearest.dir));
  assert.notEqual(fs.realpathSync(nearest.dir), fs.realpathSync(ancestor.dir));
  const selected = sets.find((row) => fs.realpathSync(row.src) === fs.realpathSync(nearest.dir));
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(selected.src, "package.json"))).version,
    "2.0.0",
  );
  assert.ok(selected.files.includes(path.join(selected.src, "index.js")));
  assert.equal(fs.existsSync(path.join(f.root, "selection-only")), false);
});

test("an ordinary graph and placement agreeing on the wrong issuer source cannot authorize copying", async (t) => {
  const f = fixture(t),
    actualSource = path.join(f.root, "actual-utility");
  fs.mkdirSync(actualSource);
  fs.writeFileSync(
    path.join(actualSource, "package.json"),
    JSON.stringify({ name: "utility", version: "1.0.0" }),
  );
  fs.writeFileSync(path.join(actualSource, "index.js"), "// exact ordinary source fixture\n");
  f.link(f.logger, "utility", { dir: actualSource });
  const state = f.state();
  const actual = actualFileCopySelection(f, state, state);
  await assert.rejects(
    actual.run(),
    /production dependency source identity does not match selected placement/,
  );
  assert.deepEqual(actual.calls, ["npm", "traversal"]);
  assert.deepEqual(actual.copied, []);
});

test("normal ordinary selection refuses a dependency available only under an unrelated downward sibling", async (t) => {
  const f = fixture(t),
    sibling = f.pkg("sibling", "1.0.0", { utility: "1.0.0" });
  f.link(f.app, "logger", f.logger);
  f.link(f.logger, "unrelated-sibling", sibling);
  f.link(sibling, "utility", f.utility);
  await assert.rejects(
    normalSourceQualifiedSelection(f)(),
    /Production dependency utility not found/,
  );
  assert.equal(fs.existsSync(path.join(f.root, "selection-only")), false);
});

test("a present dangling ordinary source cannot be treated as missing in favor of an ancestor", async (t) => {
  const f = fixture(t);
  f.link(f.app, "logger", f.logger);
  f.link({ dir: f.root }, "utility", f.utility);
  const dir = path.join(f.logger.dir, "node_modules");
  fs.mkdirSync(dir, { recursive: true });
  fs.symlinkSync(path.join(f.root, "missing-utility"), path.join(dir, "utility"), "junction");
  await assert.rejects(normalSourceQualifiedSelection(f)(), /unreadable production metadata/);
  assert.equal(fs.existsSync(path.join(f.root, "selection-only")), false);
});

test("a dangling optional dependency source cannot be accepted as an allowed omission", async (t) => {
  const f = fixture(t);
  f.rewrite(f.logger, { optionalDependencies: { "platform-only": "1.0.0" } });
  const dir = path.join(f.logger.dir, "node_modules");
  fs.mkdirSync(dir, { recursive: true });
  fs.symlinkSync(
    path.join(f.root, "missing-platform"),
    path.join(dir, "platform-only"),
    "junction",
  );
  const state = f.state(),
    actual = actualFileCopySelection(f, state, state);
  await assert.rejects(actual.run(), /unreadable production metadata/);
  assert.deepEqual(actual.copied, []);
});

test("a dangling optional peer source cannot be accepted as an allowed absence", async (t) => {
  const f = fixture(t);
  f.rewrite(f.logger, {
    peerDependencies: { "peer-api": "1.0.0" },
    peerDependenciesMeta: { "peer-api": { optional: true } },
  });
  const dir = path.join(f.logger.dir, "node_modules");
  fs.mkdirSync(dir, { recursive: true });
  fs.symlinkSync(path.join(f.root, "missing-peer"), path.join(dir, "peer-api"), "junction");
  const state = f.state(),
    actual = actualFileCopySelection(f, state, state);
  await assert.rejects(actual.run(), /unreadable production metadata/);
  assert.deepEqual(actual.copied, []);
});

function liveAbsentAiPeer(f, transitive) {
  const chat = f.pkg("chat", "4.43.0");
  const server = f.pkg("server", "1.0.0", {
    ai: "5.0.207",
    ...(transitive ? { chat: "4.43.0" } : {}),
  });
  const ai = f.pkg("ai", "5.0.207");
  f.rewrite(chat, {
    peerDependencies: { ai: "^6.0.182 || ^7.0.0" },
    peerDependenciesMeta: { ai: { optional: true } },
  });
  f.rewrite(f.app, {
    dependencies: { server: "1.0.0", ...(transitive ? {} : { chat: "4.43.0" }) },
  });
  f.link(f.app, "server", server);
  f.link(transitive ? server : f.app, "chat", chat);
  f.link(server, "ai", ai);
  const { createRequire } = require("node:module");
  assert.throws(() => createRequire(path.join(chat.dir, "package.json")).resolve("ai"), {
    code: "MODULE_NOT_FOUND",
  });
  assert.equal(
    fs.realpathSync(createRequire(path.join(server.dir, "package.json")).resolve("ai")),
    fs.realpathSync(path.join(ai.dir, "index.js")),
  );
  return { chat, server, ai };
}

test("live sibling ai5 remains nested while chat's optional ai6/7 peer remains absent", async (t) => {
  const f = fixture(t),
    { ai } = liveAbsentAiPeer(f, false);
  const sets = await normalSourceQualifiedSelection(f)();
  assert.equal(selectedSource(sets, f, "chat", "ai"), null);
  assert.equal(selectedSource(sets, f, "server", "ai"), fs.realpathSync(ai.dir));
  assert.ok(sets.some((row) => fs.realpathSync(row.src) === fs.realpathSync(ai.dir)));
  assert.equal(fs.existsSync(path.join(f.root, "selection-only")), false);
});

test("transitive shared chat escapes the live server's ai5 scope while retaining ai absence", async (t) => {
  const f = fixture(t),
    { chat, ai } = liveAbsentAiPeer(f, true);
  const sets = await normalSourceQualifiedSelection(f)();
  const chatSet = sets.find((row) => fs.realpathSync(row.src) === fs.realpathSync(chat.dir));
  assert.equal(
    path
      .relative(path.join(f.root, "selection-only"), chatSet.destination)
      .split(path.sep)
      .join("/"),
    "node_modules/chat",
  );
  assert.equal(selectedSource(sets, f, "chat", "ai"), null);
  assert.equal(selectedSource(sets, f, "server", "ai"), fs.realpathSync(ai.dir));
  assert.equal(fs.existsSync(path.join(f.root, "selection-only")), false);
});

test("an absent chat peer cannot hide a required ai5 application-root dependency", async (t) => {
  const f = fixture(t),
    { ai } = liveAbsentAiPeer(f, false);
  f.rewrite(f.app, {
    dependencies: { server: "1.0.0", chat: "4.43.0", ai: "5.0.207" },
  });
  f.link(f.app, "ai", ai);
  await assert.rejects(
    normalSourceQualifiedSelection(f)(),
    /production peer source identity does not match selected placement/,
  );
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(f.app.dir, "package.json"))).dependencies.ai,
    "5.0.207",
  );
  assert.equal(fs.existsSync(path.join(f.root, "selection-only")), false);
});

for (const debugLevel of [2, 9]) {
  for (const transitive of [false, true]) {
    test(`diagnostic level ${debugLevel} preserves absent ai with ${transitive ? "transitive" : "sibling"} chat`, async (t) => {
      const previous = process.env.NM_DEBUG_LEVEL;
      process.env.NM_DEBUG_LEVEL = String(debugLevel);
      try {
        const f = fixture(t),
          { ai } = liveAbsentAiPeer(f, transitive);
        const sets = await normalSourceQualifiedSelection(f)();
        assert.equal(selectedSource(sets, f, "chat", "ai"), null);
        assert.equal(selectedSource(sets, f, "server", "ai"), fs.realpathSync(ai.dir));
        assert.ok(sets.some((row) => fs.realpathSync(row.src) === fs.realpathSync(ai.dir)));
        assert.equal(fs.existsSync(path.join(f.root, "selection-only")), false);
      } finally {
        if (previous === undefined) delete process.env.NM_DEBUG_LEVEL;
        else process.env.NM_DEBUG_LEVEL = previous;
      }
    });
  }
  test(`diagnostic level ${debugLevel} still refuses conflicting root ai`, async (t) => {
    const previous = process.env.NM_DEBUG_LEVEL;
    process.env.NM_DEBUG_LEVEL = String(debugLevel);
    try {
      const f = fixture(t),
        { ai } = liveAbsentAiPeer(f, false);
      f.rewrite(f.app, { dependencies: { server: "1.0.0", chat: "4.43.0", ai: "5.0.207" } });
      f.link(f.app, "ai", ai);
      await assert.rejects(
        normalSourceQualifiedSelection(f)(),
        /production peer source identity does not match selected placement/,
      );
      assert.equal(
        JSON.parse(fs.readFileSync(path.join(f.app.dir, "package.json"))).dependencies.ai,
        "5.0.207",
      );
      assert.equal(fs.existsSync(path.join(f.root, "selection-only")), false);
    } finally {
      if (previous === undefined) delete process.env.NM_DEBUG_LEVEL;
      else process.env.NM_DEBUG_LEVEL = previous;
    }
  });
}
