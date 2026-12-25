const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { types } = require("node:util");

const sha256 = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
const lfHash = (bytes) => sha256(bytes.toString("utf8").replaceAll("\r\n", "\n"));
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
// Reviewed dependency-free web shims shipped by Expo CLI 57.0.31 (identical to the 54.0.23 files). Unknown names
// and changed installed bytes still fail the virtual-module inventory.
const expoWebShims = new Map([
  [
    "react-native-web/dist/exports/BackHandler/index.js",
    "9a0c87b6f4be5867f4c84bd2bdcece2291fbd67e887c9eda8480c061a8f8b0cb",
  ],
  [
    "react-native-web/dist/exports/AppRegistry/AppContainer.js",
    "2483b2373a5f8b0e4292d3ca4cf754ba97623bebafa0924e9731f89089a1fc9e",
  ],
  [
    "react-native-web/dist/cjs/exports/BackHandler/index.js",
    "6740d1a485a53fc9e9d30b0dc44746ab77507ead51c0a53022464ed7d83e7a03",
  ],
  [
    "react-native-web/dist/cjs/exports/AppRegistry/AppContainer.js",
    "b2ec37c365a0c4d1df1664f19a037fdf4c52d3069da79662f8db82d791f40a26",
  ],
]);

function boundFile(file) {
  const realPath = fs.realpathSync(file);
  return { realPath, sha256: sha256(fs.readFileSync(realPath)) };
}

function outputPath(value) {
  assert.equal(typeof value, "string", "Output path missing");
  const result = value.replaceAll("\\", "/");
  assert.ok(
    result &&
      !path.isAbsolute(result) &&
      !result.split("/").some((part) => !part || part === "." || part === ".."),
    `Invalid public output path: ${value}`,
  );
  return result;
}

// These are existing installed tools, loaded only on the opt-in path. Bind the
// implementations used to map Expo outputs and distinguish comments from strings.
function inventoryToolFiles() {
  return [
    boundFile(__filename),
    ...[
      "@expo/cli/build/src/export/metroAssetLocalPath",
      "@expo/cli/build/src/export/persistMetroAssets",
      "@expo/cli/build/src/export/exportAssets",
      "@expo/cli/build/src/export/exportApp",
      "@expo/cli/build/src/export/createMetadataJson",
      "@expo/cli/build/src/export/favicon",
      "@expo/cli/build/src/start/server/webTemplate",
      "@expo/cli/build/src/start/server/metro/serializeHtml",
      "@expo/cli/build/src/start/server/metro/withMetroMultiPlatform",
      "@expo/cli/build/src/start/server/metro/externals",
      ...[...expoWebShims.keys()].map((name) => `@expo/cli/static/shims/${name}`),
      "@expo/metro-config/build/serializer/fork/baseJSBundle",
      "@babel/parser",
      "postcss",
      "parse5",
    ].map((name) => boundFile(require.resolve(name))),
  ];
}

function rejectSourceMapComments(text, extension) {
  if (!text.includes("sourceMappingURL")) return;
  const check = (comment) => {
    assert.ok(
      !/^\s*[#@]\s*sourceMappingURL\s*=/.test(comment),
      "Source-map directive in public output",
    );
  };
  if ([".js", ".mjs", ".cjs"].includes(extension)) {
    const { comments } = require("@babel/parser").parse(text, {
      sourceType: "unambiguous",
      allowReturnOutsideFunction: true,
    });
    for (const comment of comments) check(comment.value);
  } else if (extension === ".css") {
    require("postcss")
      .parse(text)
      .walkComments((comment) => check(comment.text));
  } else if (extension === ".html") {
    const visit = (node) => {
      if (node.nodeName === "#comment") check(node.data);
      if (node.tagName === "style")
        rejectSourceMapComments(node.childNodes.map((child) => child.value ?? "").join(""), ".css");
      if (node.tagName === "script") {
        const type = node.attrs.find((attribute) => attribute.name === "type")?.value ?? "";
        const source = node.childNodes.map((child) => child.value ?? "").join("");
        if (!type || /^(?:module|(?:text|application)\/(?:java|ecma)script)$/i.test(type))
          rejectSourceMapComments(source, ".js");
      }
      for (const child of node.childNodes ?? []) visit(child);
      if (node.content) visit(node.content);
    };
    visit(require("parse5").parse(text));
  } else if (extension === ".json") {
    JSON.parse(text); // JSON strings are data, not directive comments.
  }
}

function contains(directory, target) {
  const relative = path.relative(directory, target);
  return (
    relative === "" ||
    (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`))
  );
}

// Resolve existing ancestors too: a not-yet-created directory beneath a junction
// must not disguise a private destination inside the public export.
function canonical(file) {
  if (fs.existsSync(file)) return fs.realpathSync(file);
  const parent = path.dirname(file);
  assert.notEqual(parent, file, "Inventory path has no existing ancestor");
  return path.join(canonical(parent), path.basename(file));
}

function checkLocations(request) {
  for (const value of [request.directory, request.outputDirectory, request.foundationDirectory]) {
    assert.ok(path.isAbsolute(value), "Inventory paths must be absolute");
  }
  const directory = canonical(request.directory);
  const output = canonical(request.outputDirectory);
  assert.equal(directory, request.directory, "Inventory destination changed its real path");
  assert.equal(output, request.outputDirectory, "Export destination changed its real path");
  assert.ok(
    !contains(directory, output) && !contains(output, directory),
    "Inventory and public export must be disjoint",
  );
  assert.ok(
    !contains(canonical(request.foundationDirectory), directory),
    "Inventory must stay outside foundation source/public assets",
  );
}

function writeJson(file, value, flag = "w") {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { flag, mode: 0o600 });
}

function createInventoryRequest({
  directory,
  outputDirectory,
  foundationDirectory,
  requiredFiles,
  reviewFiles = [],
  requiredPackages = [],
  copiedFiles = [],
  generatedFiles = [],
}) {
  assert.ok(path.isAbsolute(directory), "Use an absolute private inventory directory");
  const request = {
    schemaVersion: 1,
    id: crypto.randomUUID(),
    createdUtc: new Date().toISOString(),
    directory: canonical(directory),
    outputDirectory: canonical(outputDirectory),
    foundationDirectory: canonical(foundationDirectory),
    requiredFiles: requiredFiles.map(({ file, expectedLfSha256 }) => {
      const realPath = fs.realpathSync(file);
      const bytes = fs.readFileSync(realPath);
      assert.equal(
        lfHash(bytes),
        expectedLfSha256,
        `Required installed patch differs: ${realPath}`,
      );
      return { realPath, sha256: sha256(bytes), expectedLfSha256 };
    }),
    reviewFiles: reviewFiles.map((file) => ({
      realPath: fs.realpathSync(file),
      sha256: sha256(fs.readFileSync(file)),
    })),
    requiredPackages: requiredPackages.map(({ name, root }) => ({
      name,
      root: fs.realpathSync(root),
    })),
    copiedFiles: copiedFiles.map(({ file, output, kind = "reviewed-copy" }) => {
      const bound = boundFile(file);
      const name = outputPath(output);
      assert.ok(
        [
          "reviewed-copy",
          "archive-preview-script",
          "client-media-script",
          "client-push-script",
        ].includes(kind),
        "Unreviewed copied output classification",
      );
      if (kind === "archive-preview-script") {
        assert.equal(name, "archive-preview/decoder.js", "Unreviewed public script output");
        assert.equal(
          bound.realPath,
          path.join(
            canonical(foundationDirectory),
            "packages/app/public/archive-preview/decoder.js",
          ),
          "Unreviewed public script source",
        );
      }
      if (kind === "client-media-script") {
        assert.equal(name, "amble-media-worker.js", "Unreviewed public script output");
        assert.equal(
          bound.realPath,
          path.join(canonical(foundationDirectory), "packages/app/public/amble-media-worker.js"),
          "Unreviewed public script source",
        );
      }
      if (kind === "client-push-script") {
        assert.equal(name, "amble-push-worker.js", "Unreviewed public script output");
        assert.equal(
          bound.realPath,
          path.join(canonical(foundationDirectory), "packages/app/public/amble-push-worker.js"),
          "Unreviewed public script source",
        );
      }
      return { ...bound, output: name, kind };
    }),
    generatedFiles: generatedFiles.map(({ output, kind, sources }) => {
      assert.ok(
        {
          "index.html": "expo-single-html",
          "metadata.json": "expo-web-metadata",
          "favicon.ico": "expo-favicon",
        }[output] === kind,
        "Unreviewed generated output classification",
      );
      assert.ok(sources.length, "Generated output provenance missing");
      return { output, kind, sources: sources.map(boundFile) };
    }),
    toolFiles: inventoryToolFiles(),
    parserOptionsEvidence:
      "Source-bound review inputs, not observations of parser instances; exported callers still require review.",
  };
  checkLocations(request);
  fs.mkdirSync(path.dirname(request.directory), { recursive: true });
  fs.mkdirSync(request.directory, { mode: 0o700 }); // Refuse stale/reused evidence.
  const requestFile = path.join(request.directory, "request.json");
  writeJson(requestFile, request, "wx");
  return { request, requestFile, requestSha256: sha256(fs.readFileSync(requestFile)) };
}

function packageOwner(file, cache) {
  for (let directory = path.dirname(file); ; directory = path.dirname(directory)) {
    if (cache.has(directory)) return cache.get(directory);
    const manifest = path.join(directory, "package.json");
    if (fs.existsSync(manifest)) {
      const bytes = fs.readFileSync(manifest);
      const value = JSON.parse(bytes);
      // Nested package.json files often declare only ESM/CJS mode. They do not
      // replace the named package's identity or own its distribution notice.
      if (!Object.hasOwn(value, "name")) continue;
      assert.equal(typeof value.name, "string", "Invalid package owner name");
      assert.ok(value.name.trim(), "Empty package owner name");
      const owner = {
        root: directory,
        name: value.name ?? null,
        version: value.version ?? null,
        manifestSha256: sha256(bytes),
      };
      cache.set(directory, owner);
      return owner;
    }
    if (path.dirname(directory) === directory) return null;
  }
}

function moduleRecord(module, prelude, owners) {
  assert.equal(typeof module.path, "string", "Module path missing");
  assert.equal(typeof module.getSource, "function", `Module source unavailable: ${module.path}`);
  const source = module.getSource();
  assert.ok(Buffer.isBuffer(source), `Module source is not a Buffer: ${module.path}`);
  let realPath = null;
  let generator = null;
  let sourceFile = null;
  let selector = null;
  if (fs.existsSync(module.path) && fs.statSync(module.path).isFile()) {
    realPath = fs.realpathSync(module.path);
    assert.equal(
      sha256(fs.readFileSync(realPath)),
      sha256(source),
      `Module source changed: ${realPath}`,
    );
  } else {
    const shimName = module.path.startsWith("\0shim:") ? module.path.slice(6) : null;
    if (module.path === "\0polyfill:assets-registry" || expoWebShims.has(shimName)) {
      // Expo CLI 57.0.31 emits this dependency-free module instead of a file.
      // Pin both the generating implementation and its exact source; no other
      // virtual name, implementation or added dependency is admitted here.
      generator = boundFile(
        require.resolve("@expo/cli/build/src/start/server/metro/withMetroMultiPlatform"),
      );
      assert.equal(
        generator.sha256,
        "50012292a38cb679ca3f692c5a462de57bebe0f69d5c862e937141a3fc54343f",
        "Unreviewed Expo virtual-module generator",
      );
      if (shimName) {
        selector = boundFile(require.resolve("@expo/cli/build/src/start/server/metro/externals"));
        assert.equal(
          selector.sha256,
          "3deb00296dbf32542e7c754b6c2ce0fc616ff22e12ba363defc0c2478eb484b8",
          "Unreviewed Expo web-shim selector",
        );
        sourceFile = boundFile(require.resolve(`@expo/cli/static/shims/${shimName}`));
        assert.equal(
          sourceFile.sha256,
          expoWebShims.get(shimName),
          "Unreviewed Expo web-shim file",
        );
        assert.equal(sha256(source), sourceFile.sha256, "Unexpected Expo web-shim source");
        assert.equal(module.dependencies?.size, 0, "Unexpected web-shim dependencies");
      } else {
        assert.equal(
          source.toString("utf8"),
          "const assets=[];module.exports={registerAsset:s=>assets.push(s),getAssetByID:s=>assets[s-1]};",
          "Unexpected Expo asset-registry source",
        );
        assert.equal(module.dependencies?.size, 0, "Unexpected asset-registry dependencies");
      }
    }
    assert.ok(
      prelude || generator || /\?ctx=[a-f0-9]{40}$/.test(module.path),
      `Unclassified virtual module: ${module.path}`,
    );
  }
  assert.ok(module.dependencies instanceof Map, `Dependency edges unavailable: ${module.path}`);
  assert.ok(
    Array.isArray(module.output) && module.output.length > 0,
    `Transformed output unavailable: ${module.path}`,
  );
  return {
    path: module.path,
    realPath,
    kind: realPath ? "file" : "virtual",
    prelude,
    ...(generator ? { generator } : {}),
    ...(sourceFile ? { sourceFile, selector } : {}),
    sha256: sha256(source),
    lfSha256: lfHash(source),
    package: realPath ? packageOwner(realPath, owners) : null,
    outputs: module.output.map((output) => {
      assert.equal(typeof output.type, "string");
      assert.equal(
        typeof output.data?.code,
        "string",
        `Transformed code unavailable: ${module.path}`,
      );
      return { type: output.type, sha256: sha256(output.data.code) };
    }),
    dependencies: [...module.dependencies.values()].map((dependency) => {
      assert.equal(typeof dependency.data?.name, "string", "Dependency specifier missing");
      const optional = dependency.data.data?.isOptional === true;
      assert.ok(
        typeof dependency.absolutePath === "string" || optional,
        "Resolved dependency path missing",
      );
      return {
        name: dependency.data.name,
        path: dependency.absolutePath ?? null,
        optional,
        asyncType: dependency.data.data?.asyncType ?? null,
      };
    }),
  };
}

function checkDependencyClosure(modules, paths) {
  for (const module of modules) {
    for (const dependency of module.dependencies) {
      // An unresolved optional import is explicit. Every resolved edge, including
      // optional ones, must close over this invocation's graph/premodules. There
      // is currently no reviewed external-module exception for the browser export.
      assert.ok(
        (dependency.path === null && dependency.optional) || paths.has(dependency.path),
        `Unclassified dependency edge: ${module.path} -> ${dependency.name}: ${dependency.path}`,
      );
    }
  }
}

function collect(args, result) {
  const [entryPoint, preModules, graph, options] = args;
  assert.ok(
    Array.isArray(preModules) && graph.dependencies instanceof Map,
    "Unsupported Metro graph",
  );
  const serialized = typeof result === "string" ? JSON.parse(result) : result;
  assert.ok(
    Array.isArray(serialized?.artifacts),
    "Expo serializer did not return artifact metadata",
  );
  assert.ok(Array.isArray(serialized.assets), "Expo serializer did not return asset metadata");
  const assetInputs = serialized.assets.map((asset) => {
    assert.ok(Array.isArray(asset.files) && asset.files.length, "Asset source files missing");
    assert.ok(
      Array.isArray(asset.scales) && asset.scales.length === asset.files.length,
      "Asset scale/file mapping missing",
    );
    assert.equal(typeof asset.name, "string");
    assert.equal(typeof asset.type, "string");
    assert.equal(typeof asset.httpServerLocation, "string");
    const { getAssetLocalPath } = require("@expo/cli/build/src/export/metroAssetLocalPath");
    const { getBaseUrlOption } = require("@expo/metro-config/build/serializer/fork/baseJSBundle");
    const baseUrl = getBaseUrlOption(graph, options);
    return {
      type: asset.type,
      name: asset.name,
      httpServerLocation: asset.httpServerLocation,
      baseUrl,
      files: asset.files.map((file, index) => {
        const scale = asset.scales[index];
        assert.ok(Number.isFinite(scale) && scale > 0, "Invalid asset scale");
        const realPath = fs.realpathSync(file);
        const bytes = fs.readFileSync(realPath);
        return {
          realPath,
          sha256: sha256(bytes),
          bytes: bytes.length,
          scale,
          output: outputPath(getAssetLocalPath(asset, { platform: "web", scale, baseUrl })),
        };
      }),
    };
  });
  const owners = new Map();
  const modules = [
    ...preModules.map((module) => moduleRecord(module, true, owners)),
    ...[...graph.dependencies.values()].map((module) => moduleRecord(module, false, owners)),
  ];
  const paths = new Set(modules.map((module) => module.path));
  checkDependencyClosure(modules, paths);
  const artifacts = serialized.artifacts.map((artifact) => {
    assert.equal(typeof artifact.filename, "string");
    assert.ok(typeof artifact.source === "string" || Buffer.isBuffer(artifact.source));
    const memberPaths = artifact.metadata?.modulePaths;
    if (artifact.type === "js") {
      assert.ok(Array.isArray(memberPaths), `Chunk membership missing: ${artifact.filename}`);
      for (const file of memberPaths) assert.ok(paths.has(file), `Unknown chunk module: ${file}`);
      assert.ok(
        memberPaths.length || preModules.length,
        `Unexplained empty JS chunk: ${artifact.filename}`,
      );
    }
    return {
      filename: artifact.filename,
      type: artifact.type,
      sha256: sha256(artifact.source),
      bytes: Buffer.byteLength(artifact.source),
      modulePaths: memberPaths ?? [],
      requires: artifact.metadata?.requires ?? [],
    };
  });
  assert.ok(
    artifacts.some((artifact) => artifact.type === "js"),
    "No JavaScript artifacts observed",
  );
  return {
    entryPoint,
    platform: graph.transformOptions?.platform ?? null,
    environment: graph.transformOptions?.customTransformOptions?.environment ?? "client",
    dev: graph.transformOptions?.dev ?? null,
    projectRoot: options.projectRoot,
    serverRoot: options.serverRoot ?? options.projectRoot,
    serializerOptions: {
      output: options.serializerOptions?.output ?? null,
      splitChunks: options.serializerOptions?.splitChunks ?? null,
      includeSourceMaps: options.serializerOptions?.includeSourceMaps ?? null,
    },
    modules,
    artifacts,
    assetInputs,
    preludeMembership:
      "Metro premodules captured separately; Expo chunk metadata omits per-chunk premodule allocation and generated serializer boilerplate.",
  };
}

function observeMetroExport(serializer, requestFile) {
  assert.equal(
    typeof serializer,
    "function",
    "Opt-in inventory requires the existing Expo serializer",
  );
  const request = readJson(requestFile);
  assert.equal(request.schemaVersion, 1);
  assert.equal(path.resolve(requestFile), path.join(request.directory, "request.json"));
  checkLocations(request);
  const requestSha256 = sha256(fs.readFileSync(requestFile));
  // Proxy forwards every marker/descriptor, this value, argument and return. In
  // particular, asynchronous serializers return the very same promise. Observation
  // failures are durable and rejected by the parent before accepting the export.
  return new Proxy(serializer, {
    apply(target, thisArg, args) {
      const file = path.join(request.directory, `observation-${crypto.randomUUID()}.json`);
      const record = { schemaVersion: 1, requestId: request.id, requestSha256, status: "pending" };
      let observationError;
      try {
        checkLocations(request);
        writeJson(file, record, "wx");
      } catch (error) {
        observationError = error;
      }
      const saveFailure = (status, error) => {
        try {
          writeJson(file, { ...record, status, error: String(error?.message ?? error) });
        } catch {
          // If the failure itself cannot be persisted, a previous complete record
          // must not let the parent mistake this partial export for success.
          process.exitCode = 1;
        }
      };
      const success = (result) => {
        try {
          if (observationError) throw observationError;
          const inventory = collect(args, result);
          writeJson(file, { ...record, status: "complete", ...inventory });
        } catch (error) {
          saveFailure("observer-error", error);
        }
      };
      let result;
      try {
        result = Reflect.apply(target, thisArg, args);
      } catch (error) {
        saveFailure("serializer-error", error);
        throw error;
      }
      if (types.isPromise(result)) {
        Promise.prototype.then.call(result, success, (error) =>
          saveFailure("serializer-error", error),
        );
      } else {
        success(result);
      }
      return result;
    },
  });
}

function validateGeneratedOutput(entry, bytes, outputDirectory, js) {
  if (entry.kind === "expo-web-metadata") {
    assert.deepEqual(
      JSON.parse(bytes),
      { version: 0, bundler: "metro", fileMetadata: {} },
      "Unexpected web export metadata",
    );
  } else if (entry.kind === "expo-single-html") {
    const document = require("parse5").parse(bytes.toString("utf8"));
    const scripts = [];
    let hasRoot = false;
    const visit = (node) => {
      if (node.attrs?.some((attribute) => attribute.name === "id" && attribute.value === "root"))
        hasRoot = true;
      if (node.tagName === "script") {
        const src = node.attrs.find((attribute) => attribute.name === "src");
        if (src) scripts.push(src.value);
      }
      for (const child of node.childNodes ?? []) visit(child);
    };
    visit(document);
    assert.ok(hasRoot, "Generated HTML root missing");
    assert.ok(scripts.length, "Generated HTML bundle reference missing");
    for (const src of scripts) {
      const url = new URL(src, "https://amble-export.invalid/");
      assert.equal(url.origin, "https://amble-export.invalid", "External generated HTML script");
      const target = path.join(outputDirectory, decodeURIComponent(url.pathname.slice(1)));
      assert.ok(js.has(target), `Unclassified generated HTML script: ${src}`);
    }
  } else if (entry.kind === "expo-favicon") {
    assert.ok(
      bytes.length >= 6 && bytes.readUInt32LE(0) === 0x00010000 && bytes.readUInt16LE(4) === 3,
      "Unexpected Expo favicon format",
    );
  } else assert.fail(`Unclassified generated output: ${entry.output}`);
}

function classifyOutputs(request, observations) {
  const artifacts = observations.flatMap((observation) => observation.artifacts);
  const js = new Map();
  const classified = new Map();
  const classify = (filename, digest, provenance) => {
    const name = outputPath(filename);
    const previous = classified.get(name);
    if (previous) {
      assert.equal(previous.sha256, digest, `Conflicting output provenance: ${name}`);
      assert.equal(previous.provenance[0].kind, provenance.kind, `Output classes overlap: ${name}`);
      previous.provenance.push(provenance);
    } else classified.set(name, { sha256: digest, provenance: [provenance] });
  };
  for (const artifact of artifacts) {
    const file = path.resolve(request.outputDirectory, artifact.filename);
    assert.ok(contains(request.outputDirectory, file), "Artifact path escapes export");
    assert.equal(fs.realpathSync(file), file, "Artifact alias in public export");
    assert.equal(
      sha256(fs.readFileSync(file)),
      artifact.sha256,
      `Emitted artifact differs: ${artifact.filename}`,
    );
    if (artifact.type === "js") js.set(file, artifact.sha256);
    assert.notEqual(artifact.type, "map", "Source maps must not be public");
    assert.ok(
      ["js", "css"].includes(artifact.type),
      `Unclassified artifact type: ${artifact.type}`,
    );
    classify(artifact.filename, artifact.sha256, {
      kind: "serializer-artifact",
      type: artifact.type,
    });
  }
  for (const asset of observations.flatMap((observation) => observation.assetInputs)) {
    for (const [index, file] of asset.files.entries()) {
      // Expo's ordered output Map selects the last variant at one destination.
      // Preserve all source hashes; collisions between assets still fail.
      if (asset.files.slice(index + 1).some((later) => later.output === file.output)) continue;
      const replacedInputs = asset.files
        .slice(0, index)
        .filter((earlier) => earlier.output === file.output)
        .map(({ realPath, sha256: assetSha256, scale }) => ({
          source: realPath,
          sha256: assetSha256,
          scale,
        }));
      classify(file.output, file.sha256, {
        kind: "expo-asset-variant",
        source: file.realPath,
        scale: file.scale,
        mapping: "Installed Expo getAssetLocalPath/persistMetroAssetsAsync; ordered web output Map",
        ...(replacedInputs.length ? { replacedInputs } : {}),
      });
    }
  }
  for (const file of request.copiedFiles) {
    classify(file.output, file.sha256, {
      kind: file.kind ?? "reviewed-copy",
      source: file.realPath,
    });
    // This worker is an exact source-bound public copy, not a Metro module.
    // Ordinary copied JavaScript and every unknown script still require serializer evidence.
    if (["archive-preview-script", "client-media-script", "client-push-script"].includes(file.kind))
      js.set(path.join(request.outputDirectory, file.output), file.sha256);
  }
  for (const entry of request.generatedFiles) {
    const file = path.join(request.outputDirectory, entry.output);
    const bytes = fs.readFileSync(file);
    validateGeneratedOutput(entry, bytes, request.outputDirectory, js);
    classify(entry.output, sha256(bytes), {
      kind: entry.kind,
      sources: entry.sources,
      scope:
        "Explicit generated output rule; input-bound and shape-checked, not independently regenerated",
    });
  }
  return { classified, js };
}

function finishInventory(binding) {
  const { request, requestFile, requestSha256 } = binding;
  checkLocations(request);
  assert.equal(sha256(fs.readFileSync(requestFile)), requestSha256, "Inventory request changed");
  const observations = fs
    .readdirSync(request.directory)
    .filter((name) => /^observation-.*\.json$/.test(name))
    .map((name) => {
      const observation = readJson(path.join(request.directory, name));
      observation.name = name;
      return observation;
    });
  assert.ok(observations.length, "No serializer inventory was produced");
  for (const observation of observations) {
    assert.equal(observation.requestId, request.id);
    assert.equal(observation.requestSha256, requestSha256);
    assert.equal(
      observation.status,
      "complete",
      `Incomplete inventory: ${observation.name}: ${observation.error ?? observation.status}`,
    );
    assert.equal(observation.platform, "web", "Unexpected non-web export graph");
    assert.equal(observation.environment, "client", "Unexpected server export graph");
  }
  const modules = observations.flatMap((observation) => observation.modules);
  for (const file of observations.flatMap((observation) =>
    observation.assetInputs.flatMap((asset) => asset.files),
  )) {
    assert.equal(
      sha256(fs.readFileSync(file.realPath)),
      file.sha256,
      `Asset input changed: ${file.realPath}`,
    );
  }
  const emittedPaths = new Set(
    observations.flatMap((observation) =>
      observation.artifacts.flatMap((artifact) => artifact.modulePaths),
    ),
  );
  for (const module of modules) {
    if (module.realPath)
      assert.equal(
        sha256(fs.readFileSync(module.realPath)),
        module.sha256,
        `Observed source changed: ${module.realPath}`,
      );
    if (module.package)
      assert.equal(
        sha256(fs.readFileSync(path.join(module.package.root, "package.json"))),
        module.package.manifestSha256,
        `Observed package manifest changed: ${module.package.root}`,
      );
    const requiredPackage = request.requiredPackages.find(
      (entry) => entry.name === module.package?.name,
    );
    if (requiredPackage)
      assert.equal(
        module.package.root,
        requiredPackage.root,
        `Unreviewed duplicate package: ${requiredPackage.name}`,
      );
  }
  for (const file of [
    ...request.requiredFiles,
    ...request.reviewFiles,
    ...request.copiedFiles,
    ...request.generatedFiles.flatMap((entry) => entry.sources),
    ...request.toolFiles,
  ]) {
    assert.equal(
      sha256(fs.readFileSync(file.realPath)),
      file.sha256,
      `Bound source changed: ${file.realPath}`,
    );
  }
  for (const file of request.requiredFiles) {
    assert.ok(
      modules.some(
        (module) =>
          emittedPaths.has(module.path) &&
          module.realPath === file.realPath &&
          module.lfSha256 === file.expectedLfSha256,
      ),
      `Required patched module was not emitted: ${file.realPath}`,
    );
  }
  const { classified, js } = classifyOutputs(request, observations);
  const files = [];
  function visit(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      assert.ok(!entry.isSymbolicLink(), "Symlink in public export");
      if (entry.isDirectory()) visit(file);
      else {
        assert.ok(entry.isFile(), "Unexpected public file type");
        assert.ok(!/\.map$/i.test(file), "Source map in public export");
        const relative = path.relative(request.outputDirectory, file).split(path.sep).join("/");
        const classification = classified.get(relative);
        assert.ok(
          !/(^|\/)(?:\.env(?:\.|\/|$)|\.git(?:\/|$)|\.amble(?:\/|$)|\.amble(?:\/|$)|server(?:\/|$)|backups(?:\/|$)|request\.json$|observation-[^/]*\.json$)/i.test(
            relative,
          ),
          `Private/server output in public export: ${relative}`,
        );
        // Expo preserves installed asset locations in web URLs. Admit only
        // graph-observed PNG variants with exact source/output provenance;
        // dependency code, copied files and every other private path stay denied.
        assert.ok(
          !/(^|\/)node_modules(?:\/|$)/i.test(relative) ||
            (/^assets\/.+\.png$/i.test(relative) &&
              classification?.provenance.every(
                (provenanceEntry) => provenanceEntry.kind === "expo-asset-variant",
              )),
          `Dependency source output in public export: ${relative}`,
        );
        assert.ok(
          !/\.(?:[cm]?ts|tsx|jsx|map|log|pem|key|p12|pfx|sqlite|db|exe|dll|node|asar|dmg|msi)$/i.test(
            file,
          ),
          `Sensitive/source/native file in public export: ${relative}`,
        );
        const bytes = fs.readFileSync(file);
        assert.ok(bytes.length <= 25 * 1024 * 1024, `Public asset exceeds 25 MiB: ${relative}`);
        if (/\.(?:[cm]?js)$/i.test(file)) {
          assert.ok(js.has(file), `JavaScript omitted from serializer inventory: ${file}`);
        }
        assert.ok(classification, `Unclassified public output: ${relative}`);
        assert.equal(
          sha256(bytes),
          classification.sha256,
          `Classified output differs: ${relative}`,
        );
        if (/\.(?:[cm]?js|css|html|json)$/i.test(file)) {
          const text = bytes.toString("utf8");
          rejectSourceMapComments(text, path.extname(file).toLowerCase());
          assert.ok(
            !/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----(?:\r?\n|\\n)[A-Za-z0-9+/=]{32,}|sb_secret_[A-Za-z0-9_-]+/.test(
              text,
            ),
            "Private credential marker in public output",
          );
        }
        files.push({
          path: relative,
          bytes: bytes.length,
          sha256: sha256(bytes),
          provenance: classification.provenance,
        });
      }
    }
  }
  visit(request.outputDirectory);
  const present = new Set(files.map((file) => file.path));
  for (const name of classified.keys())
    assert.ok(present.has(name), `Classified output missing: ${name}`);
  const summary = {
    schemaVersion: 1,
    requestId: request.id,
    requestSha256,
    observations: observations.map(({ name }) => name),
    files,
    limits: [
      "Inventory identifies serialized sources; it does not prove advisory reachability or absence of credentials.",
      "Parser configuration needs source/call-site review; exporter/uploader dependencies are separate.",
    ],
  };
  writeJson(path.join(request.directory, "inventory.json"), summary, "wx");
  return summary;
}

module.exports = { createInventoryRequest, observeMetroExport, finishInventory };
