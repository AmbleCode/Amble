const fs = require("node:fs/promises");
const path = require("node:path");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { createRequire } = require("node:module");
const policy = require("../../../../../scripts/lib/source-map-policy");
const registrations = new WeakMap();
const sha = (value) => crypto.createHash("sha256").update(value).digest("hex");
function stamp(stat) {
  return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.nlink, stat.mode].map(String).join(":");
}
function contains(root, file) {
  const relative = path.relative(root, file);
  return (
    relative === "" ||
    (!relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative))
  );
}
async function sourceSnapshot(file, { workspace, stages, guard }) {
  const stat = await fs.lstat(file, { bigint: true });
  assert.ok(stat.isFile() && !stat.isSymbolicLink(), "SOURCE_MAP_SOURCE_KIND_DENIED");
  assert.ok(stat.size <= 32n * 1024n ** 2n, "SOURCE_MAP_SOURCE_LIMIT");
  const real = await fs.realpath(file);
  await guard(file, workspace); // Invoke the actual unchanged pinned normal unsafe-path guard.
  let root;
  const parts = path.resolve(file).split(path.sep),
    index = parts.lastIndexOf("node_modules");
  if (index >= 0) {
    const count = parts[index + 1]?.startsWith("@") ? 3 : 2;
    root = await fs.realpath(parts.slice(0, index + count).join(path.sep));
  } else root = [...stages, workspace].find((candidate) => contains(candidate, real));
  assert.ok(root && contains(root, real), "SOURCE_MAP_SOURCE_ESCAPE_DENIED");
  return { stat, real, root };
}
async function unchanged(file, before) {
  assert.equal(
    stamp(await fs.lstat(file, { bigint: true })),
    stamp(before.stat),
    "SOURCE_MAP_SOURCE_DRIFT",
  );
  assert.equal(await fs.realpath(file), before.real, "SOURCE_MAP_SOURCE_DRIFT");
}
function createCopyTransformer(original, state) {
  return async function transform(file) {
    if (!/\.[cm]?js$/i.test(file)) return original ? original(file) : null;
    const before = await sourceSnapshot(file, state);
    const prior = original ? await original(file) : null;
    // Opaque after-copy/native transforms retain their original contract and are never coerced.
    if (prior != null && typeof prior !== "string" && !Buffer.isBuffer(prior)) {
      await unchanged(file, before);
      return prior;
    }
    let input = prior;
    if (input == null) {
      const handle = await fs.open(file, "r");
      try {
        assert.equal(
          stamp(await handle.stat({ bigint: true })),
          stamp(before.stat),
          "SOURCE_MAP_SOURCE_DRIFT",
        );
        input = await handle.readFile();
        assert.equal(
          stamp(await handle.stat({ bigint: true })),
          stamp(before.stat),
          "SOURCE_MAP_SOURCE_DRIFT",
        );
      } finally {
        await handle.close();
      }
    }
    let cleaned;
    try {
      cleaned = policy.strip(input, file);
    } catch (error) {
      throw new Error(`${error.message}: ${file}`, { cause: error });
    }
    await unchanged(file, before);
    if (!cleaned.removed.length) return prior;
    const output = Buffer.isBuffer(input) ? Buffer.from(cleaned.code) : cleaned.code;
    const record = {
      source: before.real,
      sourceIdentity: stamp(before.stat),
      inputSha256: sha(input),
      outputSha256: sha(output),
      removed: cleaned.removed,
    };
    const evidence = path.join(state.evidence, sha(before.real + record.inputSha256) + ".json");
    const data = JSON.stringify(record) + "\n";
    try {
      await fs.writeFile(evidence, data, { flag: "wx" });
    } catch (error) {
      if (error.code !== "EEXIST" || (await fs.readFile(evidence, "utf8")) !== data) throw error;
    }
    return output;
  };
}
async function configureSourceMapCleanup(
  context,
  prepared,
  { provider = createRequire(path.resolve(process.argv[1])) } = {},
) {
  const { Packager } = provider("app-builder-lib/out/packager");
  assert.equal(context.packager.info.constructor, Packager, "SOURCE_MAP_TOOL_PROVIDER_MISMATCH");
  const { AsarPackager } = provider("app-builder-lib/out/asar/asarUtil");
  const framework = context.packager.info.framework;
  assert.ok(framework && typeof framework === "object", "SOURCE_MAP_FRAMEWORK_REQUIRED");
  let state = registrations.get(framework);
  if (!state) {
    const workspace = await fs.realpath(await context.packager.info.getWorkspaceRoot());
    const checker = new AsarPackager(context.packager, { resourcePath: prepared.stage });
    const evidence = path.join(prepared.stage, "private-source-map-cleanup");
    await fs.mkdir(evidence, { recursive: true });
    state = {
      workspace,
      stages: new Set(),
      evidence,
      guard: checker.protectSystemAndUnsafePaths.bind(checker),
    };
    const factory = framework.createTransformer;
    if (factory != null) assert.equal(typeof factory, "function", "SOURCE_MAP_FACTORY_INVALID");
    framework.createTransformer = function (...args) {
      const original = factory == null ? null : factory.apply(this, args);
      assert.ok(
        original == null || typeof original === "function",
        "SOURCE_MAP_TRANSFORMER_INVALID",
      );
      return createCopyTransformer(original, state);
    };
    registrations.set(framework, state);
  }
  state.stages.add(await fs.realpath(prepared.stage));
}
module.exports = { configureSourceMapCleanup, createCopyTransformer };
