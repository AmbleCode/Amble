'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { execFileSync } = require('node:child_process');
const {
  assert,
  assertEdition,
  assertEntitlements,
  assertQualification,
  sha256,
  mainEntitlements,
  childEntitlements,
  realDirectory,
  qualificationInputs,
  distributionInputBinding,
} = require('./policy.cjs');

const repository = path.resolve(__dirname, '../..');
const desktop = path.join(repository, 'app/packages/desktop');
const buildRoot = '/Volumes/New Volume/AmbleBuilds';
const launcher = '/Users/robinson/.local/bin/amble-build';
const {
  stateForRepository,
  assertCleanEnvironment,
  assertLoadedModules,
  assertPinnedOptions,
  verifyRecordedSelection,
} = require('./selection.cjs');
const { readPhysical } = require('./physical-inputs.cjs');
const { assertNativeSelectionAccepted } = require('./selection-contract.cjs');

function sourcePreflight(root = repository) {
  const desktopRoot = path.join(root, 'app/packages/desktop');
  const manifest = JSON.parse(fs.readFileSync(path.join(desktopRoot, 'package.json'), 'utf8'));
  assert(
    /^26\./.test(manifest.devDependencies['electron-builder']),
    'MAS_BUILDER_SCHEMA_UNSUPPORTED',
  );
  assert(/^\d+\.\d+\.\d+$/.test(manifest.devDependencies.electron), 'MAS_ELECTRON_PIN_REQUIRED');
  assertEdition(
    JSON.parse(fs.readFileSync(path.join(root, 'scripts/mas/amble-edition.json'), 'utf8')),
  );
  for (const [name, expected] of [
    ['entitlements.mas.plist', mainEntitlements],
    ['entitlements.mas.inherit.plist', childEntitlements],
  ])
    assertEntitlements(fs.readFileSync(path.join(desktopRoot, 'build', name), 'utf8'), expected);
  return {
    status: 'source-only',
    electronVersion: manifest.devDependencies.electron,
    builderVersion: manifest.devDependencies['electron-builder'],
    nativeQualification: 'required',
    distributionInputBinding: distributionInputBinding.status,
  };
}

function beneathExternal(file) {
  assert(typeof file === 'string' && path.isAbsolute(file), 'MAS_EXTERNAL_PATH_REQUIRED');
  const local = path.relative(buildRoot, file);
  assert(local && !local.startsWith('..') && !path.isAbsolute(local), 'MAS_EXTERNAL_PATH_REQUIRED');
  // Check every existing ancestor, including aliases which resolve inside root.
  let current = file;
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    assert(parent !== current, 'MAS_EXTERNAL_PATH_REQUIRED');
    current = parent;
  }
  assert(fs.realpathSync(current) === path.resolve(current), 'MAS_EXTERNAL_ALIAS_DENIED');
}

function checkProfile(file, { appId, teamId, development, run = execFileSync, now = Date.now() }) {
  assert(
    typeof file === 'string' &&
      path.isAbsolute(file) &&
      fs.lstatSync(file).isFile() &&
      !fs.lstatSync(file).isSymbolicLink(),
    'MAS_PROFILE_REQUIRED',
  );
  const xml = run('/usr/bin/security', ['cms', '-D', '-i', file], {
    encoding: 'utf8',
    maxBuffer: 4 * 1024 ** 2,
  });
  const profile = JSON.parse(
    run('/usr/bin/plutil', ['-convert', 'json', '-o', '-', '-'], {
      input: xml,
      encoding: 'utf8',
      maxBuffer: 4 * 1024 ** 2,
    }),
  );
  const entitlements = profile.Entitlements;
  assert(
    profile.TeamIdentifier?.includes(teamId) &&
      (entitlements?.['com.apple.application-identifier'] ??
        entitlements?.['application-identifier']) === `${teamId}.${appId}` &&
      entitlements?.['com.apple.security.app-sandbox'] === true &&
      Date.parse(profile.ExpirationDate) > now,
    'MAS_PROFILE_MISMATCH_OR_EXPIRED',
  );
  const getTaskAllow =
    entitlements?.['get-task-allow'] ?? entitlements?.['com.apple.security.get-task-allow'];
  assert(
    development
      ? Array.isArray(profile.ProvisionedDevices) && profile.ProvisionedDevices.length > 0
      : getTaskAllow !== true && !profile.ProvisionedDevices && !profile.ProvisionsAllDevices,
    'MAS_PROFILE_TYPE_MISMATCH',
  );
  return profile;
}

function nativeQualification(root, options, env) {
  // A source tree cannot qualify by providing a receipt or an environment flag.
  if (path.basename(root) !== 'inputs') qualificationInputs(root);
  const binding = selectionBinding(root, env);
  const state = stateForRepository(root, env);
  const selected = verifyRecordedSelection(state, binding.selectionFile, binding.selectionSha256);
  assertNativeSelectionAccepted(state, selected, env.AMBLE_MAS_SELECTION_CONTRACT);
  beneathExternal(env.AMBLE_MAS_SELECTION_CONTRACT);
  const inputsSha256 = sha256(JSON.stringify(qualificationInputs(root, binding)));
  const file = env.AMBLE_MAS_QUALIFICATION;
  assert(
    typeof file === 'string' &&
      path.isAbsolute(file) &&
      /^[a-f0-9]{64}$/.test(env.AMBLE_MAS_QUALIFICATION_SHA256 ?? ''),
    'MAS_NATIVE_QUALIFICATION_REQUIRED',
  );
  beneathExternal(file);
  assert(
    fs.lstatSync(file).isFile() && !fs.lstatSync(file).isSymbolicLink(),
    'MAS_QUALIFICATION_FILE_INVALID',
  );
  const bytes = readPhysical(file).bytes;
  assert(sha256(bytes) === env.AMBLE_MAS_QUALIFICATION_SHA256, 'MAS_QUALIFICATION_HASH_MISMATCH');
  const receipt = assertQualification(JSON.parse(bytes), {
    ...options,
    inputsSha256,
  });
  for (const entry of receipt.evidence) {
    beneathExternal(entry.path);
    assert(
      fs.lstatSync(entry.path).isFile() &&
        !fs.lstatSync(entry.path).isSymbolicLink() &&
        sha256(readPhysical(entry.path).bytes) === entry.sha256,
      'MAS_QUALIFICATION_EVIDENCE_MISMATCH',
    );
  }
  return receipt;
}

function selectionBinding(root, env = process.env) {
  const state = stateForRepository(root, env);
  const file = env.AMBLE_MAS_SELECTION;
  assert(
    typeof file === 'string' &&
      path.isAbsolute(file) &&
      /^[a-f0-9]{64}$/.test(env.AMBLE_MAS_SELECTION_SHA256 ?? ''),
    'MAS_NATIVE_SELECTION_REQUIRED',
  );
  beneathExternal(file);
  return {
    snapshotSha256: state.manifestSha256,
    selectionFile: file,
    selectionSha256: env.AMBLE_MAS_SELECTION_SHA256,
  };
}

function buildPreflight(
  context,
  { env = process.env, platform = process.platform, run = execFileSync } = {},
) {
  assert(platform === 'darwin', 'MAS_MACOS_BUILD_HOST_REQUIRED');
  assert(context.electronPlatformName === 'mas', 'MAS_ELECTRON_RUNTIME_REQUIRED');
  const targetNames = context.targets?.map((target) => target.name);
  assert(
    targetNames?.length === 1 && ['mas-dev', 'mas'].includes(targetNames[0]),
    'MAS_SINGLE_TARGET_REQUIRED',
  );
  const target = targetNames[0];
  const arch = { 1: 'x64', 3: 'arm64' }[context.arch];
  assert(arch, 'MAS_ARCHITECTURE_UNQUALIFIED');
  realDirectory(repository);
  beneathExternal(repository);
  for (const file of [
    context.outDir,
    context.appOutDir,
    env.AMBLE_BUILD_OUTPUT,
    env.TMPDIR,
    env.ELECTRON_CACHE,
    env.ELECTRON_BUILDER_CACHE,
    env.npm_config_cache,
  ])
    beneathExternal(file);
  // The installed launcher owns UUID, ACTIVE status, user identity and ACL checks.
  // No replacement volume enrollment or internal fallback is performed here.
  run(launcher, ['check'], { stdio: 'pipe', maxBuffer: 1024 ** 2 });
  const config = context.packager.config;
  assert(
    config.extends == null &&
      config.appId === 'net.lyrestudio.lyre.mas-host' &&
      config.forceCodeSigning === true &&
      config.publish === null &&
      config.extraMetadata?.ambleEdition === 'mac-app-store-host' &&
      config.electronFuses?.enableNodeOptionsEnvironmentVariable === false,
    'MAS_CONFIGURATION_INVALID',
  );
  assertCleanEnvironment(env);
  const snapshot = stateForRepository(repository, env);
  assert(snapshot.manifest.arch === arch, 'MAS_SNAPSHOT_ARCHITECTURE_MISMATCH');
  assertPinnedOptions(context, snapshot);
  assertLoadedModules(snapshot);
  const signing = target === 'mas-dev' ? config.masDev : config.mas;
  assert(
    signing &&
      typeof signing.identity === 'string' &&
      signing.identity.trim().length > 0 &&
      !['-', 'null'].includes(signing.identity.trim()) &&
      !/Developer ID|Installer/i.test(signing.identity),
    'MAS_SIGNING_IDENTITY_REQUIRED',
  );
  assert(/^[A-Z0-9]{10}$/.test(env.AMBLE_MAS_TEAM_ID ?? ''), 'MAS_TEAM_ID_REQUIRED');
  checkProfile(signing.provisioningProfile, {
    appId: config.appId,
    teamId: env.AMBLE_MAS_TEAM_ID,
    development: target === 'mas-dev',
    run,
  });
  const pinned = sourcePreflight();
  const desktopRequire = createRequire(path.join(desktop, 'package.json'));
  assert(
    desktopRequire('electron/package.json').version === pinned.electronVersion &&
      desktopRequire('electron-builder/package.json').version === pinned.builderVersion,
    'MAS_INSTALLED_TOOL_VERSION_MISMATCH',
  );
  // This addon resolves/consumes bookmarks separately inside each Node process.
  const addon = path.join(desktop, 'dist/mas-host/amble-bookmarks.node');
  assert(
    fs.existsSync(addon) && fs.lstatSync(addon).isFile() && !fs.lstatSync(addon).isSymbolicLink(),
    'MAS_BOOKMARK_ADDON_REQUIRED',
  );
  run('/usr/bin/lipo', ['-verify_arch', arch === 'x64' ? 'x86_64' : arch, addon], {
    stdio: 'pipe',
  });
  if (target === 'mas') nativeQualification(repository, { arch, ...pinned }, env);
  return { ...pinned, status: 'prepared-for-native-validation', target, arch, snapshot };
}

module.exports = {
  repository,
  desktop,
  buildRoot,
  sourcePreflight,
  buildPreflight,
  checkProfile,
  nativeQualification,
  selectionBinding,
};

if (require.main === module) {
  try {
    assert(
      process.argv.length === 3 && process.argv[2] === '--source',
      'MAS_USAGE: node scripts/mas/preflight.cjs --source',
    );
    process.stdout.write(`${JSON.stringify(sourcePreflight(), null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
