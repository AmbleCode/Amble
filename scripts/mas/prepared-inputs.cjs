'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { assert, sha256 } = require('./policy.cjs');
const {
  relativePath,
  contained,
  real,
  readPhysical,
  physicalInventory,
  seal,
  writeNew,
} = require('./physical-inputs.cjs');
const { assertRuntimePin, archiveInventory } = require('./runtime-archive.cjs');

const sourceRoots = [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  '.npmrc',
  'app/package.json',
  'app/package-lock.json',
  'app/packages',
  'app/plugins',
  'scripts',
  'legal',
  'node_modules',
  'app/node_modules',
];
const excludedDirectories = new Set([
  '.git',
  '.cache',
  '.wrangler',
  '.vercel',
  '.dev',
  '.expo',
  '.eas',
  '.debug',
  '.tasks',
  '.lyre',
  '.lyre-foundation',
  '.paseo',
  '.codex',
  '.claude',
  '.agents',
  '.ssh',
  'test-results',
]);

function readJson(file) {
  return JSON.parse(readPhysical(file).bytes.toString('utf8'));
}

function workspaceMap(root) {
  const result = new Map();
  function add(local) {
    relativePath(local);
    const full = path.join(root, local);
    real(full);
    const manifest = readJson(path.join(full, 'package.json'));
    assert(
      typeof manifest.name === 'string' && /^(?:@[^/\\]+\/)?[^/\\]+$/.test(manifest.name),
      'MAS_WORKSPACE_DECLARATION_INVALID',
    );
    const declarations = result.get(manifest.name) ?? [];
    assert(!declarations.includes(local), 'MAS_WORKSPACE_DECLARATION_INVALID');
    result.set(manifest.name, [...declarations, local]);
  }
  const app = readJson(path.join(root, 'app/package.json'));
  assert(Array.isArray(app.workspaces), 'MAS_WORKSPACE_DECLARATION_INVALID');
  for (const local of app.workspaces) {
    assert(!/[*!?{}]/.test(local), 'MAS_WORKSPACE_PATTERN_UNSUPPORTED');
    add(`app/${local}`);
  }
  // These two explicit root workspace patterns are the repository's declared
  // pnpm layout. Refuse a changed layout instead of following new source links.
  const pnpm = readPhysical(path.join(root, 'pnpm-workspace.yaml')).bytes.toString('utf8');
  const block = /^packages:\s*\n((?:[ \t]+.*\n)*)/m.exec(pnpm)?.[1];
  const patterns = [...(block ?? '').matchAll(/^\s*-\s*['"]([^'"]+)['"]\s*$/gm)].map(
    (match) => match[1],
  );
  assert(
    JSON.stringify(patterns) === JSON.stringify(['apps/*', 'packages/*']),
    'MAS_ROOT_WORKSPACE_PATTERN_UNSUPPORTED',
  );
  for (const directory of ['apps', 'packages']) {
    for (const child of fs.readdirSync(path.join(root, directory)).sort()) {
      const local = `${directory}/${child}`;
      if (fs.existsSync(path.join(root, local, 'package.json'))) add(local);
    }
  }
  return result;
}

function omitted(local, isDirectory) {
  const parts = local.split('/'),
    name = parts.at(-1);
  if (name.startsWith('.env') || (isDirectory && excludedDirectories.has(name))) return true;
  if (parts.includes('node_modules') && ['.bin', '.cache'].includes(name)) return true;
  return (
    isDirectory &&
    /^app\/packages\/desktop\/(?:release(?:-[^/]+)?|toolchain\/fastlane)$/.test(local)
  );
}

function materializeTree(
  source,
  destination,
  { workspaces = new Map(), roots = sourceRoots } = {},
) {
  real(source);
  assert(
    !contained(source, destination) && !contained(destination, source),
    'MAS_SNAPSHOT_OVERLAPS_SOURCE',
  );
  const materializations = [],
    inProgress = new Set();
  function copy(local, targetLocal = local) {
    relativePath(local);
    relativePath(targetLocal);
    const from = path.join(source, local),
      to = path.join(destination, targetLocal);
    const info = fs.lstatSync(from);
    if (omitted(local, info.isDirectory())) return;
    if (info.isSymbolicLink()) {
      const match = /(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(local);
      const declarations = match && workspaces.get(match[1]);
      const candidates = typeof declarations === 'string' ? [declarations] : (declarations ?? []);
      const expected = candidates.find(
        (local) => fs.realpathSync(from) === path.join(source, local),
      );
      assert(expected, 'MAS_UNDECLARED_DONOR_LINK');
      assert(!inProgress.has(expected), 'MAS_WORKSPACE_LINK_CYCLE');
      inProgress.add(expected);
      // Materialize a physical copy. Never preserve a package link or hardlink.
      materializations.push({ path: targetLocal, workspace: expected, name: match[1] });
      copy(expected, targetLocal);
      inProgress.delete(expected);
      return;
    }
    real(from);
    if (info.isDirectory()) {
      fs.mkdirSync(to, { recursive: true });
      for (const child of fs.readdirSync(from).sort())
        copy(`${local}/${child}`, `${targetLocal}/${child}`);
    } else {
      const input = readPhysical(from);
      writeNew(to, input.bytes, Number(input.info.mode & 0o777n));
    }
  }
  for (const root of roots) {
    assert(fs.existsSync(path.join(source, root)), 'MAS_PREPARED_SOURCE_ROOT_REQUIRED');
    copy(root);
  }
  // Canonical workspace files are also present, including any root workspace
  // reached through a declared dependency link. No outside package source exists.
  for (const local of new Set([...workspaces.values()].flat()))
    if (!fs.existsSync(path.join(destination, local))) copy(local);
  return materializations.sort((a, b) => a.path.localeCompare(b.path, 'en'));
}

function locateSnapshot(repository) {
  const root = path.dirname(repository),
    file = path.join(root, 'manifest.json');
  assert(
    path.basename(repository) === 'inputs' && fs.existsSync(file),
    'MAS_PREPARED_INPUTS_REQUIRED',
  );
  return root;
}

function readManifest(snapshot, expectedSha256) {
  real(snapshot);
  const input = readPhysical(path.join(snapshot, 'manifest.json'));
  assert(
    input.info.nlink === 1n && (input.info.mode & 0o222n) === 0n,
    'MAS_SNAPSHOT_MANIFEST_WRITABLE_OR_LINKED',
  );
  assert(
    /^[a-f0-9]{64}$/.test(expectedSha256 ?? '') && sha256(input.bytes) === expectedSha256,
    'MAS_SNAPSHOT_MANIFEST_MISMATCH',
  );
  const manifest = JSON.parse(input.bytes.toString('utf8'));
  assert(
    manifest.schemaVersion === 1 &&
      manifest.kind === 'amble-mas-prepared-inputs' &&
      manifest.workspace === 'inputs' &&
      Array.isArray(manifest.inventory),
    'MAS_SNAPSHOT_MANIFEST_INVALID',
  );
  return manifest;
}

function verifySnapshot(snapshot, expectedSha256) {
  const manifest = readManifest(snapshot, expectedSha256);
  real(path.join(snapshot, 'work'));
  assert(fs.lstatSync(path.join(snapshot, 'work')).isDirectory(), 'MAS_RUN_WORKSPACE_REQUIRED');
  const workspace = path.join(snapshot, 'inputs');
  const observed = physicalInventory(workspace, { readonly: true });
  assert(
    JSON.stringify(observed.entries) === JSON.stringify(manifest.inventory),
    'MAS_PREPARED_DONOR_MISMATCH',
  );
  assertMaterializations(manifest.inventory, manifest.materializations);
  const desktop = readJson(path.join(workspace, 'app/packages/desktop/package.json'));
  assert(
    desktop.devDependencies.electron === manifest.electronVersion &&
      desktop.devDependencies['electron-builder'] === manifest.builderVersion &&
      JSON.stringify(builderContract(workspace)) === JSON.stringify(manifest.builder),
    'MAS_PREPARED_TOOL_CONTRACT_MISMATCH',
  );
  relativePath(manifest.runtime.filename);
  assert(
    path.basename(manifest.runtime.filename) === manifest.runtime.filename,
    'MAS_RUNTIME_ARCHIVE_NAME_MISMATCH',
  );
  const runtime = path.join(snapshot, 'runtime', manifest.runtime.filename);
  const pin = readJson(path.join(workspace, 'scripts/mas/electron-runtime-pins.json')).versions?.[
    manifest.electronVersion
  ]?.[manifest.arch];
  const descriptor = assertRuntimePin(runtime, path.join(snapshot, 'runtime/SHASUMS256.txt'), {
    version: manifest.electronVersion,
    arch: manifest.arch,
    pin,
  });
  assert(
    JSON.stringify(descriptor) === JSON.stringify(manifest.runtime),
    'MAS_RUNTIME_DESCRIPTOR_MISMATCH',
  );
  const runtimeInventory = physicalInventory(path.join(snapshot, 'runtime'), { readonly: true });
  assert(
    JSON.stringify(runtimeInventory.entries) === JSON.stringify(manifest.runtimeInventory),
    'MAS_PREPARED_RUNTIME_MISMATCH',
  );
  assert(
    sha256(readPhysical(process.execPath).bytes) === manifest.node.sha256 &&
      process.version === manifest.node.version,
    'MAS_BUILD_NODE_MISMATCH',
  );
  const header = readPhysical(path.join(snapshot, 'manifest.json'));
  assert(sha256(header.bytes) === expectedSha256, 'MAS_SNAPSHOT_MANIFEST_MISMATCH');
  return {
    snapshot,
    workspace,
    manifest,
    manifestSha256: expectedSha256,
    inputsSha256: sha256(
      JSON.stringify({
        inventory: manifest.inventory,
        runtime: manifest.runtimeInventory,
        materializations: manifest.materializations,
        node: manifest.node,
        builder: manifest.builder,
      }),
    ),
    identitiesSha256: sha256(
      observed.identitiesSha256 + runtimeInventory.identitiesSha256 + header.stamp,
    ),
    runtime,
  };
}

function assertMaterializations(inventory, materializations) {
  assert(Array.isArray(materializations), 'MAS_WORKSPACE_MATERIALIZATIONS_REQUIRED');
  for (const entry of materializations) {
    relativePath(entry.path);
    relativePath(entry.workspace);
    const files = (prefix) =>
      inventory
        .filter((item) => item.kind === 'file' && item.path.startsWith(`${prefix}/`))
        .map((item) => ({ ...item, path: item.path.slice(prefix.length + 1) }));
    const expected = files(entry.workspace),
      actual = files(entry.path);
    assert(
      expected.length > 0 && JSON.stringify(expected) === JSON.stringify(actual),
      'MAS_WORKSPACE_MATERIALIZATION_MISMATCH',
    );
  }
}

function builderContract(workspace) {
  const require = createRequire(path.join(workspace, 'app/packages/desktop/package.json'));
  const base = path.dirname(require.resolve('app-builder-lib/package.json'));
  assert(contained(workspace, base), 'MAS_BUILDER_OUTSIDE_SNAPSHOT');
  const manifest = readJson(path.join(base, 'package.json'));
  assert(manifest.version === '26.18.0', 'MAS_BUILDER_SELECTION_VERSION_UNSUPPORTED');
  const files = [
    'out/electron/ElectronFramework.js',
    'out/platformPackager.js',
    'out/util/electronGet.js',
    'out/util/appFileCopier.js',
    'out/node-module-collector/traversalNodeModulesCollector.js',
    'helpers/dynamic-import.js',
  ];
  return {
    version: manifest.version,
    files: files.map((local) => ({
      path: path.relative(workspace, path.join(base, local)).split(path.sep).join('/'),
      sha256: sha256(readPhysical(path.join(base, local)).bytes),
    })),
  };
}

async function prepareInputs({ source, destination, archive, checksums, arch }) {
  real(source);
  assert(!fs.existsSync(destination), 'MAS_SNAPSHOT_DESTINATION_EXISTS');
  const desktopManifest = readJson(path.join(source, 'app/packages/desktop/package.json'));
  const version = desktopManifest.devDependencies.electron;
  const pin = readJson(path.join(source, 'scripts/mas/electron-runtime-pins.json')).versions?.[
    version
  ]?.[arch];
  const runtime = assertRuntimePin(archive, checksums, { version, arch, pin });
  fs.mkdirSync(destination, { recursive: false, mode: 0o700 });
  real(destination);
  const workspace = path.join(destination, 'inputs');
  fs.mkdirSync(workspace);
  const materializations = materializeTree(source, workspace, { workspaces: workspaceMap(source) });
  fs.mkdirSync(path.join(workspace, 'app/packages/desktop/.cache'), { recursive: true });
  const runtimeFile = path.join(destination, 'runtime', runtime.filename);
  writeNew(runtimeFile, readPhysical(archive).bytes);
  writeNew(path.join(destination, 'runtime/SHASUMS256.txt'), readPhysical(checksums).bytes);
  assertRuntimePin(runtimeFile, path.join(destination, 'runtime/SHASUMS256.txt'), {
    version,
    arch,
    pin,
  });
  const require = createRequire(path.join(workspace, 'app/packages/desktop/package.json'));
  assert(contained(workspace, require.resolve('yauzl')), 'MAS_RUNTIME_READER_OUTSIDE_SNAPSHOT');
  const members = await archiveInventory(runtimeFile, require('yauzl'));
  writeNew(
    path.join(destination, 'runtime/members.json'),
    Buffer.from(JSON.stringify(members) + '\n'),
  );
  const builder = builderContract(workspace);
  seal(workspace);
  seal(path.join(destination, 'runtime'));
  const inventory = physicalInventory(workspace, { readonly: true }).entries;
  assertMaterializations(inventory, materializations);
  const manifest = {
    schemaVersion: 1,
    kind: 'amble-mas-prepared-inputs',
    workspace: 'inputs',
    arch,
    electronVersion: version,
    builderVersion: desktopManifest.devDependencies['electron-builder'],
    node: { version: process.version, sha256: sha256(readPhysical(process.execPath).bytes) },
    builder,
    runtime,
    materializations,
    inventory,
    runtimeInventory: physicalInventory(path.join(destination, 'runtime'), { readonly: true })
      .entries,
  };
  const bytes = Buffer.from(JSON.stringify(manifest) + '\n');
  writeNew(path.join(destination, 'manifest.json'), bytes, 0o444);
  fs.mkdirSync(path.join(destination, 'work'), { mode: 0o700 });
  const verified = verifySnapshot(destination, sha256(bytes));
  return {
    snapshot: destination,
    manifestSha256: sha256(bytes),
    inputsSha256: verified.inputsSha256,
    status: 'prepared-only',
  };
}

function configuredRuntime(desktop) {
  const workspace = path.resolve(desktop, '../../..');
  if (
    path.basename(workspace) !== 'inputs' ||
    !fs.existsSync(path.join(path.dirname(workspace), 'manifest.json'))
  )
    return undefined;
  const manifest = readJson(path.join(path.dirname(workspace), 'manifest.json'));
  relativePath(manifest.runtime.filename);
  return path.join(path.dirname(workspace), 'runtime', manifest.runtime.filename);
}

module.exports = {
  sourceRoots,
  workspaceMap,
  materializeTree,
  locateSnapshot,
  readManifest,
  verifySnapshot,
  builderContract,
  assertMaterializations,
  prepareInputs,
  configuredRuntime,
};
