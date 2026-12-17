const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const esbuild = require("esbuild");
const obfuscator = require("javascript-obfuscator");
const { sensitiveTextKinds } = require("../../../../../scripts/lib/packaged-personal-data.cjs");
const policy = require("./policy.cjs");
const sourceMapPolicy = require("../../../../../scripts/lib/source-map-policy");
const { configureSourceMapCleanup } = require("./source-maps.cjs");
const originals = new WeakMap();
const buildStages = new WeakMap();
function sourceConfiguration(config) {
  if (!originals.has(config)) originals.set(config, { ...config });
  return originals.get(config);
}
async function buildStage(context, desktop) {
  const config = context.packager.config;
  sourceConfiguration(config);
  if (!buildStages.has(config)) {
    buildStages.set(
      config,
      (async () => {
        const cache = path.join(desktop, ".cache");
        await fs.mkdir(cache, { recursive: true });
        return fs.mkdtemp(path.join(cache, "source-protection-"));
      })(),
    );
  }
  const root = await buildStages.get(config);
  const os = { darwin: "mac", win32: "win", linux: "linux" }[context.electronPlatformName];
  const arch = require("builder-util").Arch[context.arch];
  if (!os || !arch) throw new Error("RELEASE_SOURCE_TARGET_INVALID");
  return { stage: path.join(root, `${os}-${arch}`), mappingRoot: path.join(root, "${os}-${arch}") };
}
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const normalized = (name) => name.split(path.sep).join("/");

async function write(file, bytes) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, bytes);
}

async function transformJavascript(source, { name, platform = "node", obfuscate = false }) {
  const findings = sensitiveTextKinds(source);
  if (findings.length)
    throw new Error(`RELEASE_SOURCE_INPUT_DENIED: ${name}: ${findings.join(", ")}`);
  if (sourceMapPolicy.findings(source, name).length)
    throw new Error(`RELEASE_INLINE_MAP_DENIED: ${name}`);
  const result = await esbuild.transform(source, {
    loader: "js",
    sourcefile: name,
    target: "es2022",
    platform,
    minify: true,
    // Renderer chunks are separate classic scripts that share one global scope. keepNames adds a
    // hoisted `__name` helper to every file, and minification gives each file's helper a short
    // name; a lazily loaded chunk then overwrites the main bundle's helper (`var n=...`), so
    // every later `n(fn, "name")` calls Object.defineProperty with no descriptor and the root
    // provider throws, leaving a blank window. The names Metro already mangled are not worth
    // keeping, so browser assets skip it. Node files are modules with their own scope.
    keepNames: platform !== "browser",
    legalComments: "eof",
    sourcemap: "external",
    sourcesContent: true,
  });
  let code = result.code;
  let obfuscationMap;
  if (obfuscate) {
    // Explicit leaf allowlist; do not rename exported bindings, properties or wire values.
    // No anti-debugging, console suppression, eval, dead code or control-flow inflation.
    const protectedCode = obfuscator.obfuscate(code, {
      target: "node",
      seed: 140102026,
      compact: true,
      renameGlobals: false,
      renameProperties: false,
      reservedNames: [
        "^TaskBudgetController$",
        "^readTaskBudgetLimits$",
        "^TASK_BUDGET_LABEL$",
        "^__name$",
      ],
      controlFlowFlattening: false,
      deadCodeInjection: false,
      debugProtection: false,
      debugProtectionInterval: 0,
      disableConsoleOutput: false,
      selfDefending: false,
      simplify: false,
      splitStrings: false,
      numbersToExpressions: false,
      stringArray: true,
      stringArrayEncoding: [],
      stringArrayRotate: false,
      stringArrayShuffle: false,
      stringArrayIndexShift: false,
      stringArrayWrappersCount: 0,
      stringArrayCallsTransform: false,
      stringArrayThreshold: 1,
      transformObjectKeys: false,
      sourceMap: true,
      sourceMapMode: "separate",
      sourceMapSourcesMode: "sources-content",
      inputFileName: name,
      sourceMapFileName: "private.obfuscate.map",
    });
    code = protectedCode.getObfuscatedCode().replace(/\/\/[@#]\s*sourceMappingURL=[^\r\n]*/g, "");
    obfuscationMap = protectedCode.getSourceMap();
  }
  // The public attribution line occupies one generated line. Keep private map
  // positions accurate; the obfuscation map then chains into the minifier map.
  const shift = (map) => {
    const value = JSON.parse(map);
    value.mappings = ";" + value.mappings;
    return JSON.stringify(value);
  };
  // A hashbang is only valid on the first line, so the attribution line goes below it. The map
  // shift above stays exact because a hashbang line carries no mappings.
  const hashbang = /^#!.*\n/.exec(code)?.[0] ?? "";
  return {
    code: `${hashbang}${policy.BANNER}\n${code.slice(hashbang.length)}`,
    map: obfuscate ? result.map : shift(result.map),
    obfuscationMap: obfuscationMap && shift(obfuscationMap),
  };
}

async function prepareProtectedSources({
  desktop,
  inputs = policy.inputsForDesktop(desktop),
  include = () => true,
  stage: suppliedStage,
  mappingRoot,
}) {
  const cache = path.join(desktop, ".cache");
  await fs.mkdir(cache, { recursive: true });
  const stage = suppliedStage || (await fs.mkdtemp(path.join(cache, "source-protection-")));
  await fs.mkdir(stage, { recursive: true });
  const entries = [];
  const foundObfuscated = new Set();
  const mappings = [];
  let inputBytes = 0;
  let outputBytes = 0;
  for (const input of inputs) {
    const destination = path.join(stage, "payload", input.name);
    const stat = await fs.lstat(input.from);
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw new Error(`RELEASE_SOURCE_DIRECTORY_DENIED: ${input.name}`);
    mappings.push({ ...input, staged: destination });
    async function walk(directory, relative = "") {
      for (const item of await fs.readdir(directory, { withFileTypes: true })) {
        const file = path.join(directory, item.name);
        const local = relative + item.name;
        if (item.isSymbolicLink())
          throw new Error(`RELEASE_SOURCE_LINK_DENIED: ${input.name}/${local}`);
        if (item.isDirectory()) {
          await walk(file, local + "/");
          continue;
        }
        if (!item.isFile()) throw new Error(`RELEASE_SOURCE_FILE_DENIED: ${input.name}/${local}`);
        const name = `${input.name}/dist/${local}`;
        if (/\.map$/i.test(local)) {
          // Compiler maps are excluded from public files by builder. Retain the
          // map privately only when its corresponding script is a release input.
          if (
            policy.JAVASCRIPT.test(local.slice(0, -4)) &&
            include(input, local.slice(0, -4), await fs.stat(file))
          ) {
            await write(
              path.join(stage, "private-maps", name.replace(/\.map$/i, ".compiler.map")),
              await fs.readFile(file),
            );
          }
          continue;
        }
        if (!include(input, local, await fs.stat(file))) continue;
        if (policy.OMIT.test(local)) continue;
        const target = path.join(destination, local);
        if (input.name === "server" && policy.isVerbatimVendor(local.replace(/^dist\//, ""))) {
          // Pinned vendored source: copy untouched and record its hash. Fail on any drift.
          const bytes = await fs.readFile(file);
          const pin = policy.verbatimPin(local);
          if ((pin || policy.JAVASCRIPT.test(local)) && sha256(bytes) !== pin)
            throw new Error(`RELEASE_VENDOR_PIN_MISMATCH: ${name}`);
          await write(target, bytes);
          await fs.chmod(target, (await fs.stat(file)).mode);
          if (policy.JAVASCRIPT.test(local))
            entries.push({
              location: input.location,
              path: `${input.to}/${local}`,
              sha256: sha256(bytes),
              mode: "verbatim",
            });
          continue;
        }
        if (!policy.JAVASCRIPT.test(local)) {
          await fs.mkdir(path.dirname(target), { recursive: true });
          await fs.copyFile(file, target);
          continue;
        }
        const source = await fs.readFile(file, "utf8");
        const obfuscate = policy.OBFUSCATED_FILES.has(name);
        const transformed = await transformJavascript(source, {
          name,
          platform: input.platform,
          obfuscate,
        });
        await write(target, transformed.code);
        await fs.chmod(target, (await fs.stat(file)).mode);
        await write(path.join(stage, "private-maps", name + ".minify.map"), transformed.map);
        if (obfuscate) {
          foundObfuscated.add(name);
          await write(
            path.join(stage, "private-maps", name + ".obfuscate.map"),
            transformed.obfuscationMap,
          );
        }
        entries.push({
          location: input.location,
          path: `${input.to}/${local}`,
          sha256: sha256(transformed.code),
          mode: obfuscate ? "obfuscated" : "minified",
        });
        inputBytes += Buffer.byteLength(source);
        outputBytes += Buffer.byteLength(transformed.code);
      }
    }
    await walk(input.from);
  }
  for (const name of policy.OBFUSCATED_FILES) {
    if (!foundObfuscated.has(name)) throw new Error(`RELEASE_OBFUSCATION_INPUT_MISSING: ${name}`);
  }
  if (!entries.length) throw new Error("RELEASE_SOURCE_INPUT_EMPTY");
  const manifest = {
    schema: 1,
    esbuild: esbuild.version,
    obfuscator: require("javascript-obfuscator/package.json").version,
    entries: entries.sort((a, b) =>
      `${a.location}/${a.path}`.localeCompare(`${b.location}/${b.path}`),
    ),
  };
  const desktopMapping = mappings.find((input) => input.name === "desktop");
  if (!desktopMapping) throw new Error("RELEASE_DESKTOP_INPUT_MISSING");
  await write(
    path.join(desktopMapping.staged, path.basename(policy.MANIFEST)),
    JSON.stringify(manifest),
  );
  await write(
    path.join(stage, "receipt.json"),
    JSON.stringify(
      {
        schema: 1,
        files: entries.length,
        obfuscated: foundObfuscated.size,
        inputBytes,
        outputBytes,
      },
      null,
      2,
    ),
  );
  return { stage, mappingRoot: mappingRoot || stage, mappings, manifest, inputBytes, outputBytes };
}

function configureProtectedSources(config, prepared) {
  if (config.asar === false) throw new Error("RELEASE_SOURCE_ASAR_REQUIRED");
  const original = sourceConfiguration(config);
  if (!Array.isArray(original.files) || !Array.isArray(original.extraResources))
    throw new Error("RELEASE_SOURCE_CONFIG_INVALID");
  const renderer = original.extraResources.filter((input) => input.to === "app-dist");
  if (renderer.length !== 1) throw new Error("RELEASE_RENDERER_MAPPING_REQUIRED");
  const archives = prepared.mappings.filter((input) => input.location === "archive");
  const stagedPath = (input) => path.join(prepared.mappingRoot, "payload", input.name);
  // Builder has already normalized release config strings into FileSets. A
  // separate negative-only matcher acquires a default **/* during traversal.
  // Keep replacement exclusions in the original root set, without mutating the
  // pristine filters used to prepare later targets; only metadata is implicit.
  const { doMergeConfigs } = require("app-builder-lib/out/util/config/config");
  const files = doMergeConfigs([{ files: structuredClone(original.files) }]).files;
  let rootFiles = files.find((entry) => entry.from == null && entry.to == null);
  if (!rootFiles) {
    rootFiles = { filter: [] };
    files.unshift(rootFiles);
  }
  rootFiles.filter = [
    ...(rootFiles.filter || []),
    "package.json",
    ...archives.map((input) => `!${input.to}/**/*`),
  ];
  config.files = [
    ...files,
    ...archives.map((input) => ({ from: stagedPath(input), to: input.to, filter: ["**/*"] })),
  ];
  config.extraResources = original.extraResources.map((input) =>
    input.to === "app-dist"
      ? { ...input, from: stagedPath(prepared.mappings.find((entry) => entry.name === "app")) }
      : input,
  );
  config.extraMetadata = { ...original.extraMetadata, ambleSourceProtection: 1 };
  const desktop = path.resolve(__dirname, "../..");
  config.asarUnpack = [
    ...original.asarUnpack,
    ...archives.flatMap((input) =>
      original.asarUnpack
        .filter((pattern) => pattern.startsWith(input.to + "/"))
        .map(
          (pattern) =>
            `${normalized(path.relative(desktop, stagedPath(input)))}/${pattern.slice(input.to.length + 1)}`,
        ),
    ),
  ];
}

function validateManifestEntry(entry, expected) {
  if (!entry || typeof entry !== "object") throw new Error("RELEASE_SOURCE_MANIFEST_INVALID");
  const { location, path: name } = entry;
  const key = `${location}/${name}`;
  if (
    !["archive", "resources"].includes(location) ||
    typeof name !== "string" ||
    name.includes("\\") ||
    name.split("/").some((part) => !part || part === "." || part === "..") ||
    expected.has(key) ||
    !/^[a-f0-9]{64}$/.test(entry.sha256) ||
    !["minified", "obfuscated", "verbatim"].includes(entry.mode) ||
    (entry.mode === "verbatim"
      ? !policy.isVerbatimVendor(policy.verbatimRest(location, name) ?? "")
      : !policy.isProtectedJavascript(location, name))
  )
    throw new Error("RELEASE_SOURCE_MANIFEST_INVALID");
  return key;
}

async function verifyProtectedPayload(
  resources,
  { asar = require("@electron/asar"), vendorCheck = verifyVendorPins } = {},
) {
  const archive = path.join(resources, "app.asar");
  const manifest = JSON.parse(asar.extractFile(archive, policy.MANIFEST).toString("utf8"));
  if (manifest.schema !== 1 || !Array.isArray(manifest.entries) || !manifest.entries.length)
    throw new Error("RELEASE_SOURCE_MANIFEST_INVALID");
  const expected = new Set();
  let obfuscated = 0;
  const verbatim = new Set();
  for (const entry of manifest.entries) {
    const key = validateManifestEntry(entry, expected);
    const { location, path: name } = entry;
    if (verbatim.has(key)) throw new Error("RELEASE_SOURCE_MANIFEST_INVALID");
    if (entry.mode === "verbatim") verbatim.add(key);
    else expected.add(key);
    if (entry.mode === "obfuscated") obfuscated++;
    const bytes =
      location === "archive"
        ? asar.extractFile(archive, path.normalize(name))
        : await fs.readFile(path.join(resources, name));
    if (sha256(bytes) !== entry.sha256) throw new Error(`RELEASE_SOURCE_HASH_MISMATCH: ${key}`);
    if (entry.mode === "verbatim") {
      // The packaged bytes must equal the pinned original bytes the runtime check enforces.
      const rest = policy.verbatimRest(location, name);
      if (sha256(bytes) !== policy.verbatimPin(rest))
        throw new Error(`RELEASE_VENDOR_PIN_MISMATCH: ${key}`);
    }
  }
  const actual = asar
    .listPackage(archive)
    .map((name) => normalized(name).replace(/^\/+/, ""))
    .filter((name) => policy.isProtectedJavascript("archive", name))
    .map((name) => `archive/${name}`);
  async function walk(dir, prefix) {
    for (const item of await fs.readdir(dir, { withFileTypes: true })) {
      if (item.isSymbolicLink()) throw new Error("RELEASE_RENDERER_LINK_DENIED");
      const name = prefix + item.name;
      if (item.isDirectory()) await walk(path.join(dir, item.name), name + "/");
      else if (policy.isProtectedJavascript("resources", name)) actual.push(`resources/${name}`);
    }
  }
  await walk(path.join(resources, "app-dist"), "app-dist/");
  if (actual.length !== expected.size || actual.some((name) => !expected.has(name)))
    throw new Error("RELEASE_SOURCE_COVERAGE_MISMATCH");
  const pilot =
    "archive/node_modules/@getpaseo/server/dist/server/features/agent-session/task-budgets/controller.js";
  if (
    obfuscated !== policy.OBFUSCATED_FILES.size ||
    !manifest.entries.some(
      (entry) => `${entry.location}/${entry.path}` === pilot && entry.mode === "obfuscated",
    )
  )
    throw new Error("RELEASE_OBFUSCATION_COVERAGE_MISMATCH");
  // Part of the packaged-release gate: pinned vendored files must be present and unchanged.
  const vendor = vendorCheck(resources, { asar });
  if (vendor)
    console.log(`Verified ${vendor.files} pinned Kokoro vendor files are byte-identical.`);
  return { files: expected.size, obfuscated };
}

// Release check: every pinned Kokoro vendored file in the packaged app.asar must exist, in both
// server layouts, with exactly the pinned bytes the runtime frontend check enforces.
function verifyVendorPins(resources, { asar = require("@electron/asar") } = {}) {
  const archive = path.join(resources, "app.asar");
  let files = 0;
  for (const layout of ["server", "src"])
    for (const [file, pin] of Object.entries(policy.pins())) {
      const name = `node_modules/@getpaseo/server/dist/${layout}/server/speech/providers/local/kokoro/vendor/${file}`;
      let bytes;
      try {
        bytes = asar.extractFile(archive, path.normalize(name));
      } catch {
        throw new Error(`RELEASE_VENDOR_PIN_MISSING: ${name}`);
      }
      if (sha256(bytes) !== pin) throw new Error(`RELEASE_VENDOR_PIN_MISMATCH: ${name}`);
      files++;
    }
  return { files };
}

module.exports = {
  verifyVendorPins,
  configureSourceMapCleanup,
  sourceConfiguration,
  buildStage,
  transformJavascript,
  prepareProtectedSources,
  configureProtectedSources,
  verifyProtectedPayload,
};
