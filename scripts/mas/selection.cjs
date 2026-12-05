'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { assert, sha256 } = require('./policy.cjs');
const { contained, relativePath, readPhysical, writeNew } = require('./physical-inputs.cjs');
const { verifySnapshot, locateSnapshot, builderContract } = require('./prepared-inputs.cjs');
const {
  archiveInventory,
  extractedInventory,
  compareExtraction,
} = require('./runtime-archive.cjs');
const { toolingDigest } = require('./selection-contract.cjs');

function stateForRepository(repository, env = process.env) {
  const snapshot = locateSnapshot(repository);
  return verifySnapshot(snapshot, env.AMBLE_MAS_SNAPSHOT_SHA256);
}

function assertCleanEnvironment(env) {
  for (const [key, value] of Object.entries(env)) {
    if (!value) continue;
    assert(
      !/^(?:NODE_PATH|NODE_OPTIONS|NODE_COMPILE_CACHE|NODE_V8_COVERAGE|VITEST|ESBUILD_BINARY_PATH|SHARP_FORCE_GLOBAL_LIBVIPS|LD_PRELOAD|LD_LIBRARY_PATH|SZA_PATH|USE_SYSTEM_7ZA|APP_BUILDER_BIN)$/i.test(
        key,
      ) &&
        !/^DYLD_/i.test(key) &&
        !/^npm_config_(?:arch|target_arch|platform|target_platform|runtime|disturl|nodedir|devdir|build_from_source)$/i.test(
          key,
        ) &&
        !/electron.*(?:mirror|custom|override|remote_checksums)/i.test(key),
      'MAS_AMBIENT_TOOL_OVERRIDE_DENIED',
    );
  }
  assert(env.USE_HARD_LINKS !== 'true', 'MAS_BUILD_HARDLINKS_DENIED');
}

function assertLoadedModules(state) {
  for (const file of Object.keys(require.cache))
    assert(contained(state.workspace, file), 'MAS_TOOL_MODULE_OUTSIDE_SNAPSHOT');
}

function assertPinnedOptions(context, state) {
  const config = context.packager.config;
  const runDirectory = process.env.AMBLE_MAS_RUN_DIRECTORY ?? process.env.LYRE_MAS_RUN_DIRECTORY;
  assert(
    typeof runDirectory === 'string' &&
      runDirectory !== path.join(state.snapshot, 'work') &&
      contained(path.join(state.snapshot, 'work'), runDirectory) &&
      contained(runDirectory, context.appOutDir) &&
      contained(runDirectory, context.outDir) &&
      config.directories?.buildResources === 'build',
    'MAS_OUTPUT_OUTSIDE_RUN_DIRECTORY',
  );
  assert(
    config.electronDist === state.runtime &&
      typeof config.electronDist === 'string' &&
      config.electronVersion === state.manifest.electronVersion &&
      config.npmRebuild === false &&
      config.nodeGypRebuild !== true &&
      !config.buildDependenciesFromSource &&
      !config.electronDownload &&
      !config.electronGet &&
      !config.electronBranding &&
      !config.downloadAlternateFFmpeg &&
      !config.onNodeModuleFile &&
      !config.extraFiles?.length &&
      !context.packager.info.options?.prepackaged,
    'MAS_PINNED_SELECTION_OPTIONS_REQUIRED',
  );
  for (const options of [config.mac, config.mas, config.masDev]) {
    for (const key of [
      'files',
      'extraFiles',
      'extraResources',
      'asarUnpack',
      'asar',
      'electronDist',
      'electronDownload',
      'electronGet',
      'electronVersion',
    ])
      assert(options?.[key] == null, 'MAS_PLATFORM_PAYLOAD_OVERRIDE_DENIED');
  }
  assert(
    path.resolve(context.packager.projectDir) ===
      path.join(state.workspace, 'app/packages/desktop') &&
      path.resolve(context.packager.info.appDir) ===
        path.join(state.workspace, 'app/packages/desktop'),
    'MAS_PROJECT_OUTSIDE_SNAPSHOT',
  );
  assert(
    JSON.stringify(builderContract(state.workspace)) === JSON.stringify(state.manifest.builder),
    'MAS_BUILDER_IMPLEMENTATION_MISMATCH',
  );
  const { filePatterns, unpackPatterns } = require('./policy.cjs');
  const provider = createRequire(path.join(state.workspace, 'app/packages/desktop/package.json'));
  const { doMergeConfigs } = provider('app-builder-lib/out/util/config/config');
  const payload = provider('./scripts/source-protection/index.cjs').sourceConfiguration(config);
  const expectedFiles = doMergeConfigs([{ files: [...filePatterns] }]).files;
  assert(
    JSON.stringify(payload.files) === JSON.stringify(expectedFiles) &&
      JSON.stringify(payload.asarUnpack) === JSON.stringify(unpackPatterns) &&
      JSON.stringify(payload.asar) === JSON.stringify({ smartUnpack: false }),
    'MAS_PAYLOAD_FILTER_OVERRIDE_DENIED',
  );
  const expectedResources = [
    { from: '../../../scripts/mas/amble-edition.json', to: 'amble-edition.json' },
    { from: '../app/dist', to: 'app-dist' },
    { from: '../app/assets/legal', to: 'legal' },
    { from: 'assets/editor-targets', to: 'editor-target-icons' },
    { from: 'assets/icon.png', to: 'icon.png' },
    { from: 'dist/mas-host', to: 'mas-host', filter: ['amble-bookmarks.node'] },
    { from: '../server/dist/server/builtin-plugins', to: 'builtin-plugins' },
  ];
  assert(
    JSON.stringify(payload.extraResources) === JSON.stringify(expectedResources),
    'MAS_RESOURCE_OVERRIDE_DENIED',
  );
  const allowed = new Set([
    'extends',
    'appId',
    'productName',
    'executableName',
    'npmRebuild',
    'forceCodeSigning',
    'publish',
    'extraMetadata',
    'directories',
    'protocols',
    'files',
    'asar',
    'asarUnpack',
    'extraResources',
    'electronFuses',
    'beforePack',
    'afterPack',
    'afterExtract',
    'afterSign',
    'afterAllArtifactBuild',
    'mac',
    'mas',
    'masDev',
    'electronVersion',
    'electronDist',
    '_configurationFile',
  ]);
  assert(
    Object.keys(config).every((key) => allowed.has(key)),
    'MAS_UNREVIEWED_BUILDER_OPTION',
  );
}

function donorSelection(fileSets, state, appOutDir) {
  const inventory = new Map(state.manifest.inventory.map((entry) => [entry.path, entry]));
  const selected = [];
  for (const set of fileSets) {
    assert(
      contained(state.workspace, set.src) && contained(appOutDir, set.destination),
      'MAS_SELECTED_DONOR_OUTSIDE_SNAPSHOT',
    );
    for (const file of set.files) {
      assert(contained(set.src, file), 'MAS_SELECTED_DONOR_SOURCE_ESCAPE');
      const info = fs.lstatSync(file);
      assert(!info.isSymbolicLink(), 'MAS_SELECTED_DONOR_LINK_DENIED');
      if (info.isDirectory()) continue;
      const source = relativePath(path.relative(state.workspace, file).split(path.sep).join('/'));
      const expected = inventory.get(source),
        input = readPhysical(file);
      assert(
        expected?.kind === 'file' &&
          input.info.nlink === 1n &&
          expected.sha256 === sha256(input.bytes) &&
          expected.bytes === input.bytes.length &&
          expected.mode === Number(input.info.mode & 0o777n),
        'MAS_SELECTED_DONOR_MISMATCH',
      );
      const destination = relativePath(
        path
          .relative(appOutDir, path.join(set.destination, path.relative(set.src, file)))
          .split(path.sep)
          .join('/'),
      );
      selected.push({
        source,
        destination,
        sha256: expected.sha256,
        bytes: expected.bytes,
        mode: expected.mode,
      });
    }
  }
  return selected.sort((a, b) =>
    `${a.destination}:${a.source}`.localeCompare(`${b.destination}:${b.source}`, 'en'),
  );
}

function installCollectorObservation(context, state, record) {
  const require = createRequire(path.join(state.workspace, 'app/packages/desktop/package.json'));
  const copier = require('app-builder-lib/out/util/appFileCopier');
  const original = copier.computeNodeModuleFileSets;
  assert(typeof original === 'function', 'MAS_BUILDER_COLLECTOR_UNAVAILABLE');
  const originalManager = context.packager.info.getPackageManager;
  const originalWorkspace = context.packager.info.getWorkspaceRoot;
  // Use builder26's existing deterministic traversal collector, without an
  // ambient npm/pnpm executable or an externally reported workspace root.
  context.packager.info.getPackageManager = async () => 'traversal';
  context.packager.info.getWorkspaceRoot = async () => path.join(state.workspace, 'app');
  copier.computeNodeModuleFileSets = async (...args) => {
    assert(args[0] === context.packager, 'MAS_FOREIGN_PACKAGER_SELECTION_DENIED');
    const before = verifySnapshot(state.snapshot, state.manifestSha256);
    assert(
      before.identitiesSha256 === state.identitiesSha256,
      'MAS_PREPARED_INPUT_IDENTITY_CHANGED',
    );
    const sets = await original(...args);
    record.donorCalls++;
    record.donors.push(...donorSelection(sets, state, context.appOutDir));
    const after = verifySnapshot(state.snapshot, state.manifestSha256);
    assert(
      after.identitiesSha256 === before.identitiesSha256,
      'MAS_DONOR_CHANGED_DURING_SELECTION',
    );
    return sets;
  };
  return {
    copier,
    restore() {
      copier.computeNodeModuleFileSets = original;
      context.packager.info.getPackageManager = originalManager;
      context.packager.info.getWorkspaceRoot = originalWorkspace;
    },
  };
}

function installWorkspaceSelection(provider, state) {
  const { Packager } = provider('app-builder-lib/out/packager');
  const originalManager = Packager.prototype.getPackageManager;
  const originalWorkspace = Packager.prototype.getWorkspaceRoot;
  assert(
    typeof originalManager === 'function' && typeof originalWorkspace === 'function',
    'MAS_BUILDER_WORKSPACE_API_UNAVAILABLE',
  );
  function assertProject(packager) {
    assert(
      path.resolve(packager.projectDir) === path.join(state.workspace, 'app/packages/desktop'),
      'MAS_FOREIGN_PACKAGER_SELECTION_DENIED',
    );
  }
  // Apply before construction: builder resolves user hooks through
  // getWorkspaceRoot before beforePack, which otherwise probes ambient npm.
  Packager.prototype.getPackageManager = async function () {
    assertProject(this);
    return 'traversal';
  };
  Packager.prototype.getWorkspaceRoot = async function () {
    assertProject(this);
    return path.join(state.workspace, 'app');
  };
  return {
    restore() {
      Packager.prototype.getPackageManager = originalManager;
      Packager.prototype.getWorkspaceRoot = originalWorkspace;
    },
  };
}

async function observeExtraction(context, state, record) {
  assertPinnedOptions(context, state);
  const require = createRequire(path.join(state.workspace, 'app/packages/desktop/package.json'));
  const expected = await archiveInventory(state.runtime, require('yauzl'));
  const memberFile = path.join(state.snapshot, 'runtime/members.json');
  assert(
    JSON.stringify(expected) === JSON.stringify(JSON.parse(readPhysical(memberFile).bytes)),
    'MAS_RUNTIME_MEMBER_MANIFEST_MISMATCH',
  );
  record.runtimeMembersSha256 = compareExtraction(expected, extractedInventory(context.appOutDir));
  record.runtimeArchiveSha256 = state.manifest.runtime.sha256;
  const after = verifySnapshot(state.snapshot, state.manifestSha256);
  assert(after.identitiesSha256 === state.identitiesSha256, 'MAS_PREPARED_INPUT_IDENTITY_CHANGED');
}

function selectionRecord(state, record, kind) {
  assert(
    record.runtimeMembersSha256 && record.donorCalls > 0 && record.donors.length > 0,
    'MAS_NATIVE_SELECTION_INCOMPLETE',
  );
  const donors = [
    ...new Map(
      record.donors.map((entry) => [`${entry.destination}:${entry.source}`, entry]),
    ).values(),
  ].sort((a, b) =>
    `${a.destination}:${a.source}`.localeCompare(`${b.destination}:${b.source}`, 'en'),
  );
  assert(
    new Set(donors.map((entry) => entry.destination)).size === donors.length,
    'MAS_SELECTED_DONOR_COLLISION',
  );
  return {
    schemaVersion: 1,
    kind,
    platform: 'darwin',
    arch: state.manifest.arch,
    toolingSha256: toolingDigest(state),
    inputsSha256: state.inputsSha256,
    snapshotSha256: state.manifestSha256,
    builder: state.manifest.builder,
    runtimeArchiveSha256: record.runtimeArchiveSha256,
    runtimeMembersSha256: record.runtimeMembersSha256,
    donorCalls: record.donorCalls,
    donors,
  };
}

function writeSelection(state, record, kind, runDirectory) {
  assert(
    contained(path.join(state.snapshot, 'work'), runDirectory) &&
      runDirectory !== path.join(state.snapshot, 'work'),
    'MAS_RUN_DIRECTORY_INVALID',
  );
  const result = selectionRecord(state, record, kind);
  const bytes = Buffer.from(JSON.stringify(result, null, 2) + '\n');
  const file = path.join(runDirectory, 'selection.json');
  writeNew(file, bytes, 0o444);
  return { file, sha256: sha256(bytes), ...result };
}

function verifyRecordedSelection(state, file, expectedSha256) {
  const bytes = readPhysical(file).bytes;
  assert(sha256(bytes) === expectedSha256, 'MAS_SELECTION_RECORD_HASH_MISMATCH');
  const record = JSON.parse(bytes);
  const members = JSON.parse(readPhysical(path.join(state.snapshot, 'runtime/members.json')).bytes);
  assert(
    record.schemaVersion === 1 &&
      record.kind === 'packaged-mas-dev' &&
      record.platform === 'darwin' &&
      record.arch === state.manifest.arch &&
      record.inputsSha256 === state.inputsSha256 &&
      record.snapshotSha256 === state.manifestSha256 &&
      JSON.stringify(record.builder) === JSON.stringify(state.manifest.builder) &&
      record.toolingSha256 === toolingDigest(state) &&
      record.runtimeArchiveSha256 === state.manifest.runtime.sha256 &&
      record.runtimeMembersSha256 === sha256(JSON.stringify(members)) &&
      Number.isSafeInteger(record.donorCalls) &&
      record.donorCalls > 0 &&
      Array.isArray(record.donors) &&
      record.donors.length > 0,
    'MAS_NATIVE_SELECTION_REQUIRED',
  );
  const inventory = new Map(state.manifest.inventory.map((entry) => [entry.path, entry]));
  const destinations = new Set();
  for (const entry of record.donors) {
    relativePath(entry.source);
    relativePath(entry.destination);
    assert(!destinations.has(entry.destination), 'MAS_RECORDED_DONOR_COLLISION');
    destinations.add(entry.destination);
    const actual = inventory.get(entry.source);
    assert(
      actual?.kind === 'file' &&
        actual.sha256 === entry.sha256 &&
        actual.bytes === entry.bytes &&
        actual.mode === entry.mode,
      'MAS_RECORDED_DONOR_MISMATCH',
    );
  }
  return record;
}

function assertSameSelection(expected, actual) {
  assert(
    expected.runtimeArchiveSha256 === actual.runtimeArchiveSha256 &&
      expected.runtimeMembersSha256 === actual.runtimeMembersSha256 &&
      JSON.stringify(expected.donors) === JSON.stringify(actual.donors),
    'MAS_QUALIFIED_SELECTION_MISMATCH',
  );
}

module.exports = {
  stateForRepository,
  assertCleanEnvironment,
  assertLoadedModules,
  assertPinnedOptions,
  donorSelection,
  installCollectorObservation,
  installWorkspaceSelection,
  observeExtraction,
  selectionRecord,
  writeSelection,
  verifyRecordedSelection,
  assertSameSelection,
};
