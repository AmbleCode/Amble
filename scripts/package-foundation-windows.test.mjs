import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  unlinkSync,
  realpathSync,
  lstatSync,
  readlinkSync,
  symlinkSync,
  existsSync,
  cpSync,
  renameSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  verifyFrozenSource,
  verifyPreparedDependencies,
  auditCandidate,
  parseArguments,
  buildArguments,
} from './package-foundation-windows.mjs';
const hash = (data) => createHash('sha256').update(data).digest('hex');

// These packaging checks read tooling the public export deliberately withholds. They
// run on the private source tree, where the files exist; the public lane records them
// as out of scope instead of failing on a file it cannot ship.
const PRIVATE_ONLY_PACKAGING_FILES = [
  'audit-packaged-personal-data.mjs',
  'check-paseo-updates.mjs',
  'lib/upstream-check.mjs',
];
const missingPrivatePackagingFile = PRIVATE_ONLY_PACKAGING_FILES.find(
  (file) => !existsSync(new URL(file, import.meta.url)),
);
const privateOnlySkip = missingPrivatePackagingFile
  ? `private-only packaging tooling is withheld from the public export (missing ${missingPrivatePackagingFile})`
  : false;

test('app-only packaging omits runtime production and retains mandatory preparation guards', async () => {
  const source = readFileSync(
    new URL('../app/packages/desktop/scripts/before-pack.js', import.meta.url),
    'utf8',
  );
  async function invoke(environment, speechFailure = false, sourceFailure = false) {
    const calls = [];
    const hook = {};
    const config = {};
    const prepared = { stage: '/candidate/protected', manifest: { entries: [] } };
    const include = () => true;
    const context = { arch: 1, electronPlatformName: 'win32', packager: { config } };
    runInNewContext(source, {
      __dirname: '/candidate/app/packages/desktop/scripts',
      exports: hook,
      process: { execPath: process.execPath, env: environment },
      console: { log() {} },
      require(name) {
        if (name === 'node:path') return createRequire(import.meta.url)(name);
        if (name === 'node:child_process')
          return { execFileSync: (_command, args) => calls.push(args) };
        if (name === 'node:fs')
          return {
            existsSync: () => true,
            statSync: () => ({ isFile: () => true }),
            readdirSync: () => ['asset'],
            readFileSync: (file) =>
              file.endsWith('marketplace-public.json')
                ? 'null'
                : JSON.stringify({ schema: 1, omnirouteVersion: '3.8.50', repository: 'fixture' }),
          };
        if (name === './check-server-dist-integrity.cjs')
          return {
            resolveDist: () => '/candidate/dist',
            verifyImageDecoderRuntime: () => calls.push('image-decoder'),
            verifyNativePreviewAssets: () => {},
          };
        if (name.endsWith('/check-package.cjs'))
          return {
            verifyPreparedSpeechTarget: () => {
              calls.push('speech');
              if (speechFailure) throw new Error('speech-unqualified');
            },
          };
        if (/^\.\/build-(?:native-|linux-portal)/.test(name)) return {};
        if (name === './vendor-baguette.cjs') return { vendorBaguette: async () => {} };
        if (name === './vendor-serve-sim.cjs') return { vendorServeSim: async () => {} };
        if (name === './stage-computer-use.cjs')
          return {
            stageComputerUse: async (options) => calls.push(['computer-use', options.platform]),
          };
        if (name === './build-windows-vdd.cjs')
          return { buildWindowsVdd: (arch, output) => calls.push(['windows-vdd', arch, output]) };
        if (name === './build-windows-elevated-input.cjs')
          return {
            buildWindowsElevatedInput: (arch, output) =>
              calls.push(['windows-elevated-input', arch, output]),
          };
        if (name === './development-tools/index.cjs')
          return { buildMacDevelopmentTools: () => calls.push('mac-development-tools') };
        if (name === './source-protection/file-filters.cjs')
          return {
            createSourceInclusion(value) {
              assert.equal(value, context);
              calls.push('source-inclusion');
              return include;
            },
          };
        if (name === './source-protection/index.cjs')
          return {
            async buildStage(value) {
              assert.equal(value, context);
              calls.push('source-stage');
              return { stage: prepared.stage };
            },
            async prepareProtectedSources(options) {
              assert.equal(options.include, include);
              assert.equal(options.stage, prepared.stage);
              calls.push('source-prepare');
              if (sourceFailure) throw new Error('source-unqualified');
              return prepared;
            },
            async configureSourceMapCleanup(value, sources) {
              assert.equal(value, context);
              assert.equal(sources, prepared);
              calls.push('source-map-cleanup');
            },
            configureProtectedSources(value, sources) {
              assert.equal(value, config);
              assert.equal(sources, prepared);
              calls.push('source-configure');
            },
          };
        throw new Error(`Unexpected hook import: ${name}`);
      },
    });
    await hook.default(context);
    return calls;
  }
  // The old switch no longer exists; whatever it is set to, packaging never prepares a runtime.
  for (const value of [undefined, '1', '0']) {
    const calls = await invoke({ AMBLE_PREPARE_OMNIROUTE_RUNTIME: value });
    // The image-consent gate was removed (owner decision 2026-11-17); the decoder and speech
    // checks still come first, then the Windows display driver.
    assert.deepEqual(calls.slice(0, 2), ['image-decoder', 'speech']);
    assert.equal(calls[2][0], 'windows-vdd');
    const vddCalls = calls.filter((call) => Array.isArray(call) && call[0] === 'windows-vdd');
    assert.equal(vddCalls.length, 1);
    assert.equal(vddCalls[0][1], 'x64');
    assert.ok(vddCalls[0][2].replaceAll('\\', '/').endsWith('/dist/native-vdd-x64'));
    const elevated = calls.find((call) => call[0] === 'windows-elevated-input');
    assert.equal(elevated[1], 'x64');
    assert.ok(elevated[2].replaceAll('\\', '/').endsWith('/dist/native-elevated-input-x64'));
    const commands = calls.filter(Array.isArray).map((args) => args[0]);
    assert.equal(commands.filter((file) => /omniroute/u.test(file)).length, 0);
    assert.ok(commands.some((file) => file.endsWith('build-account-public-config.cjs')));
    assert.deepEqual(calls.slice(-5), [
      'source-inclusion',
      'source-stage',
      'source-prepare',
      'source-configure',
      'source-map-cleanup',
    ]);
    await assert.rejects(
      invoke({ AMBLE_PREPARE_OMNIROUTE_RUNTIME: value }, true),
      /speech-unqualified/,
    );
    await assert.rejects(
      invoke({ AMBLE_PREPARE_OMNIROUTE_RUNTIME: value }, false, true),
      /source-unqualified/,
    );
  }
});
const parseBuilderArguments = (argumentsList) =>
  createRequire(new URL('../app/package.json', import.meta.url))('yargs/yargs')(
    argumentsList,
  ).parse();
function forwardedArguments(argumentsList) {
  const separator = argumentsList.indexOf('--');
  assert.notEqual(separator, -1, 'missing forwarded argument separator');
  return argumentsList.slice(separator + 1);
}
function composedBuilderArguments(desktopScriptName, forwarded) {
  const desktop = JSON.parse(
    readFileSync(new URL('../app/packages/desktop/package.json', import.meta.url), 'utf8'),
  );
  const script = desktop.scripts[desktopScriptName];
  const start = script.indexOf('electron-builder');
  assert.notEqual(start, -1, `missing electron-builder in ${desktopScriptName}`);
  return [...script.slice(start).split(/\s+/).slice(1).filter(Boolean), ...forwarded];
}
function publishModes(argumentsList) {
  return argumentsList.flatMap((argument, index) =>
    argument === '--publish' ? [argumentsList[index + 1]] : [],
  );
}
function fixture(t) {
  const parent = realpathSync(tmpdir());
  const root = mkdtempSync(join(parent, 'amble-candidate-test-'));
  t.after(() => {
    assert.equal(dirname(realpathSync(root)), parent);
    rmSync(root, { recursive: true, force: true });
  });
  const stage = join(root, 'stage');
  mkdirSync(stage);
  function git(args) {
    const result = spawnSync('git', ['-C', stage, ...args], {
      encoding: 'utf8',
      windowsHide: true,
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  }
  git(['init', '-q']);
  git(['config', 'core.autocrlf', 'false']);
  writeFileSync(join(stage, 'source.js'), 'export const value = 1;\n');
  writeFileSync(join(stage, '.gitignore'), '*.ignored\n');
  git(['add', '.']);
  git([
    '-c',
    'user.name=Candidate Test',
    '-c',
    'user.email=candidate@example.invalid',
    'commit',
    '-qm',
    'fixture',
  ]);
  const commit = git(['rev-parse', 'HEAD']);
  git(['checkout', '--detach', '-q']);
  const files = ['.gitignore', 'source.js'].map((path) => {
    const data = readFileSync(join(stage, path));
    return { path, type: 'file', bytes: data.length, sha256: hash(data) };
  });
  const manifest = join(root, 'source-manifest.json');
  const data = JSON.stringify({ schemaVersion: 1, commit, files });
  writeFileSync(manifest, data);
  return { root, stage, manifest, commit, manifestSha256: hash(data), git };
}
test('requires a complete detached committed snapshot and independently pinned manifest', (t) => {
  const f = fixture(t);
  assert.equal(verifyFrozenSource(f).sourceFiles, 2);
  assert.throws(
    () => verifyFrozenSource({ ...f, manifestSha256: '0'.repeat(64) }),
    /digest mismatch/,
  );
  assert.throws(() => verifyFrozenSource(f, f.stage), /live workspace/);
  f.git(['checkout', '-b', 'mutable']);
  assert.throws(() => verifyFrozenSource(f), /detached/);
});
test('rejects dirty source and untracked inputs even when ignored by Git', (t) => {
  const f = fixture(t);
  writeFileSync(join(f.stage, 'new.ignored'), 'undeclared source');
  assert.throws(() => verifyFrozenSource(f), /Additional non-generated.*new\.ignored/);
  rmSync(join(f.stage, 'new.ignored'));
  writeFileSync(join(f.stage, 'source.js'), 'changed');
  assert.throws(() => verifyFrozenSource(f), /dirty/);
});

function preparedSpeechFixture(t, qualification = 'qualified') {
  const f = fixture(t);
  const runtime = 'app/packages/server/src/server/speech/providers/local/sherpa/native-runtime';
  const target = `${process.platform}-${process.arch}`;
  mkdirSync(join(f.stage, runtime), { recursive: true });
  const files = ['sherpa-onnx.node', 'sherpa-onnx-c-api.dll'].map((name) => {
    const bytes = Buffer.from(`native fixture ${name}`);
    return { name, bytes: bytes.length, sha256: hash(bytes) };
  });
  writeFileSync(
    join(f.stage, runtime, 'source.json'),
    JSON.stringify({
      schemaVersion: 1,
      sherpaVersion: '2.0.3',
      targets: { [target]: { qualification, files } },
    }),
  );
  writeFileSync(
    join(f.stage, runtime, 'integrity.cjs'),
    readFileSync(new URL(`../${runtime}/integrity.cjs`, import.meta.url)),
  );
  f.git(['add', '.']);
  f.git([
    '-c',
    'user.name=Candidate Test',
    '-c',
    'user.email=candidate@example.invalid',
    'commit',
    '-qm',
    'speech descriptor',
  ]);
  f.commit = f.git(['rev-parse', 'HEAD']);
  const inventory = f
    .git(['ls-files'])
    .split('\n')
    .map((path) => {
      const bytes = readFileSync(join(f.stage, path));
      return { path, type: 'file', bytes: bytes.length, sha256: hash(bytes) };
    });
  const manifest = JSON.stringify({ schemaVersion: 1, commit: f.commit, files: inventory });
  writeFileSync(f.manifest, manifest);
  f.manifestSha256 = hash(manifest);
  f.assets = join(f.stage, runtime, 'assets');
  f.native = join(f.assets, target);
  mkdirSync(f.native, { recursive: true });
  for (const { name } of files) writeFileSync(join(f.native, name), `native fixture ${name}`);
  return f;
}

test('admits exact qualified speech bytes while retaining native inventory and hash denial', (t) => {
  const f = preparedSpeechFixture(t);
  assert.equal(verifyFrozenSource(f).sourceFiles, 4);
  writeFileSync(join(f.native, 'extra.dll'), 'undeclared');
  assert.throws(() => verifyFrozenSource(f), /NATIVE_SPEECH_PAYLOAD_INVENTORY_MISMATCH/);
  unlinkSync(join(f.native, 'extra.dll'));
  writeFileSync(join(f.native, 'sherpa-onnx.node'), 'changed');
  assert.throws(() => verifyFrozenSource(f), /NATIVE_SPEECH_PAYLOAD_HASH_MISMATCH/);
});

test('refuses unqualified or foreign-target prepared speech assets', (t) => {
  const pending = preparedSpeechFixture(t, 'pending');
  assert.throws(() => verifyFrozenSource(pending), /NATIVE_SPEECH_PAYLOAD_UNQUALIFIED/);
  const foreign = preparedSpeechFixture(t);
  mkdirSync(join(foreign.assets, 'foreign-target'));
  assert.throws(() => verifyFrozenSource(foreign), /speech target inventory/);
});

test('refuses linked prepared speech targets even when their bytes remain inside staging', (t) => {
  const f = preparedSpeechFixture(t);
  const relocated = join(f.stage, 'app/node_modules/speech-fixture');
  mkdirSync(dirname(relocated), { recursive: true });
  renameSync(f.native, relocated);
  symlinkSync(relocated, f.native, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => verifyFrozenSource(f), /NATIVE_SPEECH_PATH_LINKED/);
});

test('does not admit native speech assets without frozen descriptor and integrity tooling', (t) => {
  const f = fixture(t);
  const assets = join(
    f.stage,
    'app/packages/server/src/server/speech/providers/local/sherpa/native-runtime/assets',
  );
  mkdirSync(assets, { recursive: true });
  assert.throws(
    () => verifyFrozenSource(f),
    /speech integrity tooling or descriptor is not frozen/,
  );
});
test('rejects incomplete manifests and duplicate entries', (t) => {
  const f = fixture(t);
  const inventory = JSON.parse(readFileSync(f.manifest));
  inventory.files[1] = inventory.files[0];
  let data = JSON.stringify(inventory);
  writeFileSync(f.manifest, data);
  assert.throws(
    () => verifyFrozenSource({ ...f, manifestSha256: hash(data) }),
    /complete committed tree/,
  );
  inventory.files.pop();
  data = JSON.stringify(inventory);
  writeFileSync(f.manifest, data);
  assert.throws(() => verifyFrozenSource({ ...f, manifestSha256: hash(data) }), /incomplete/);
});
test('allows only known generated output roots, not arbitrary ignored paths', (t) => {
  const f = fixture(t);
  const output = join(f.stage, 'app/packages/app/dist');
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, 'index.html'), 'generated');
  const generatedValidator = join(
    f.stage,
    'app/packages/protocol/src/generated/validation/ws-outbound.aot.ts',
  );
  mkdirSync(join(generatedValidator, '..'), { recursive: true });
  writeFileSync(generatedValidator, 'generated');
  assert.throws(() => verifyFrozenSource(f), /Additional non-generated.*ws-outbound\.aot\.ts/);
  assert.equal(verifyFrozenSource({ ...f, allowProtocolValidator: true }).sourceFiles, 2);
  const generatedDefaults = join(generatedValidator, '../message-defaults.ts');
  writeFileSync(generatedDefaults, 'generated');
  rmSync(generatedValidator);
  assert.throws(() => verifyFrozenSource(f), /Additional non-generated.*message-defaults\.ts/);
  assert.equal(verifyFrozenSource({ ...f, allowProtocolValidator: true }).sourceFiles, 2);
  writeFileSync(join(generatedValidator, '../undeclared.ts'), 'unexpected');
  assert.throws(
    () => verifyFrozenSource({ ...f, allowProtocolValidator: true }),
    /Additional non-generated.*undeclared\.ts/,
  );
  rmSync(join(generatedValidator, '../undeclared.ts'));
  const highlightAssets = join(f.stage, 'app/packages/highlight/src/generated/pierre-assets.ts');
  mkdirSync(join(highlightAssets, '..'), { recursive: true });
  writeFileSync(highlightAssets, 'generated');
  writeFileSync(join(highlightAssets, '../pierre-scopes.json'), '{}');
  assert.throws(() => verifyFrozenSource(f), /Additional non-generated/);
  assert.equal(verifyFrozenSource({ ...f, allowProtocolValidator: true }).sourceFiles, 2);
  writeFileSync(join(f.stage, 'app/local.config.js'), 'unexpected');
  assert.throws(
    () => verifyFrozenSource({ ...f, allowProtocolValidator: true }),
    /Additional non-generated.*local\.config\.js/,
  );
});
test('requires prepared dependency metadata matching frozen lock; does not install', (t) => {
  const f = fixture(t);
  const base = join(f.stage, 'app');
  mkdirSync(base, { recursive: true });
  const lock = {
    lockfileVersion: 3,
    packages: {
      'node_modules/example': { version: '1', resolved: 'fixture', integrity: 'sha512-fixture' },
    },
  };
  writeFileSync(join(base, 'package-lock.json'), JSON.stringify(lock));
  assert.throws(() => verifyPreparedDependencies(f.stage), /Prepare locked/);
  mkdirSync(join(base, 'node_modules'));
  writeFileSync(join(base, 'node_modules/.package-lock.json'), JSON.stringify(lock));
  assert.equal(verifyPreparedDependencies(f.stage).installedPackages, 1);
  lock.packages['node_modules/example'].version = '2';
  writeFileSync(join(base, 'node_modules/.package-lock.json'), JSON.stringify(lock));
  assert.throws(() => verifyPreparedDependencies(f.stage), /differs/);
});

test('Windows/default frozen gate rejects Android native trees even with protocol generation enabled', (t) => {
  const f = fixture(t);
  const native = join(f.stage, 'app/packages/app/android/app');
  mkdirSync(native, { recursive: true });
  writeFileSync(join(native, 'build.gradle'), 'unexpected native source');
  assert.throws(
    () => verifyFrozenSource({ ...f, allowProtocolValidator: true }),
    /Additional non-generated.*android/,
  );
});
test('candidate audit requires payload, exact legal bytes and unsigned EXE checks', (t) => {
  const f = fixture(t);
  const base = join(f.stage, 'app/packages');
  const release = join(base, 'desktop/release');
  const packagedLegal = join(release, 'win-unpacked/resources/legal');
  const sourceLegal = join(base, 'app/assets/legal');
  mkdirSync(packagedLegal, { recursive: true });
  mkdirSync(sourceLegal, { recursive: true });
  mkdirSync(join(base, 'desktop/e2e'), { recursive: true });
  writeFileSync(
    join(base, 'desktop/e2e/packaged-image-smoke.js'),
    readFileSync(new URL('../app/packages/desktop/e2e/packaged-image-smoke.js', import.meta.url)),
  );
  writeFileSync(join(base, 'desktop/package.json'), JSON.stringify({ version: '0.1.1' }));
  const names = [
    'third-party-notices.txt',
    'PASEO-LICENSE.txt',
    'OpenDots-LICENSE.txt',
    'Orca-LICENSE.txt',
    'expo-two-way-audio-LICENSE.txt',
    'astro-LICENSE.txt',
    'DeskPad-LICENSE.txt',
    'HeadTTS-English-LICENSE.txt',
    'CMUdict-NOTICE.txt',
    'third-party-notices.generated.txt',
    'manifest.json',
  ];
  for (const name of names) {
    writeFileSync(join(sourceLegal, name), 'legal');
    writeFileSync(join(packagedLegal, name), 'legal');
  }
  for (const name of [
    'Amble-Setup-0.1.1-x64.exe',
    'Amble-Setup-0.1.1-x64.zip',
    'win-unpacked/Amble.exe',
    'win-unpacked/resources/app.asar',
  ])
    writeFileSync(join(release, name), 'fixture');
  const checks = [];
  const deps = {
    audit: () => ({ passed: true }),
    unsigned: (path) => checks.push(path),
    productName: () => {},
    images: (options) => {
      assert.equal(options.platform, 'win32');
      assert.equal(options.arch, 'x64');
      assert.equal(
        options.sourceFeaturePath,
        join(base, 'server/dist/server/features/file-previews/image-input'),
      );
      assert.equal(
        options.sourceProtectionPath,
        join(base, 'desktop/scripts/source-protection/index.cjs'),
      );
      return [{ name: 'synthetic helper inventory' }];
    },
  };
  assert.equal(auditCandidate(f.stage, deps).artifacts.length, 4);
  assert.equal(checks.length, 2);
  // The newly integrated Bot editor's own license is mandatory and source-byte bound.
  const openDotsLicense = join(packagedLegal, 'OpenDots-LICENSE.txt');
  writeFileSync(openDotsLicense, 'changed OpenDots license');
  assert.throws(() => auditCandidate(f.stage, deps), /legal bytes differ/);
  writeFileSync(openDotsLicense, 'legal');
  rmSync(openDotsLicense);
  assert.throws(() => auditCandidate(f.stage, deps), /legal file inventory differs/);
  writeFileSync(openDotsLicense, 'legal');

  assert.throws(
    () => auditCandidate(f.stage, { ...deps, releaseDirectory: 'relative-output' }),
    /absolute path/,
  );
  assert.throws(
    () =>
      auditCandidate(f.stage, {
        ...deps,
        releaseDirectory: join(release, 'Amble-Setup-0.1.1-x64.zip'),
      }),
    /real directory/,
  );
  // A recovery can retain the failed unpacked tree and audit newly packaged output.
  const recoveredRelease = join(f.root, 'recovered-release');
  cpSync(release, recoveredRelease, { recursive: true });
  const recoveredChecks = [];
  const recovered = {
    ...deps,
    releaseDirectory: recoveredRelease,
    audit: (path) => {
      assert.equal(path, join(recoveredRelease, 'win-unpacked'));
      return { passed: true };
    },
    unsigned: (path) => recoveredChecks.push(path),
    images: (options) => {
      assert.equal(options.appPath, join(recoveredRelease, 'win-unpacked'));
      return deps.images(options);
    },
  };
  writeFileSync(join(recoveredRelease, 'Amble-Setup-0.1.1-x64.zip'), 'recovered zip');
  const recovery = auditCandidate(f.stage, recovered);
  assert.equal(recovery.artifacts[1].sha256, hash('recovered zip'));
  assert.deepEqual(recoveredChecks, [
    join(recoveredRelease, 'win-unpacked/Amble.exe'),
    join(recoveredRelease, 'Amble-Setup-0.1.1-x64.exe'),
  ]);
  writeFileSync(join(recoveredRelease, 'win-unpacked/resources/legal', names[0]), 'changed');
  assert.throws(() => auditCandidate(f.stage, recovered), /legal bytes differ/);
  assert.throws(
    () =>
      auditCandidate(f.stage, {
        ...deps,
        productName: () => {
          throw new Error('Windows executable FileDescription must be "Amble"');
        },
      }),
    /FileDescription must be "Amble"/,
  );
  assert.throws(
    () => auditCandidate(f.stage, { ...deps, images: undefined }),
    /PACKAGED_IMAGE_ARTIFACTS_INVALID/,
  );
  assert.throws(
    () => auditCandidate(f.stage, { ...deps, audit: () => ({ passed: false }) }),
    /payload audit failed/,
  );
  assert.throws(
    () =>
      auditCandidate(f.stage, {
        ...deps,
        unsigned: () => {
          throw new Error('signed');
        },
      }),
    /signed/,
  );
  writeFileSync(join(base, 'desktop/package.json'), JSON.stringify({ version: '0.1.6-test' }));
  for (const extension of ['exe', 'zip'])
    writeFileSync(join(release, `Amble-Setup-0.1.6-test-x64.${extension}`), 'test fixture');
  const privateTest = auditCandidate(f.stage, deps);
  assert.equal(privateTest.version, '0.1.6-test');
  assert.deepEqual(
    privateTest.artifacts.slice(0, 2).map((artifact) => artifact.name),
    ['Amble-Setup-0.1.6-test-x64.exe', 'Amble-Setup-0.1.6-test-x64.zip'],
  );
  assert.throws(
    () => auditCandidate(f.stage, { ...deps, audit: () => ({ passed: false }) }),
    /payload audit failed/,
  );
  writeFileSync(join(packagedLegal, names[0]), 'changed');
  assert.throws(() => auditCandidate(f.stage, deps), /legal bytes differ/);
  rmSync(join(packagedLegal, names[0]));
  mkdirSync(join(packagedLegal, names[0]));
  assert.throws(() => auditCandidate(f.stage, deps), /legal resources must be regular files/);
});
test('candidate command retains legacy defaults and cannot request publication', () => {
  assert.throws(() => parseArguments(['--publish']), /Expected/);
  assert.throws(() => parseArguments([]), /prerequisites/);
  assert.ok(buildArguments.includes('build:desktop:win:updates'));
  const forwarded = forwardedArguments(buildArguments);
  assert.ok(!forwarded.includes('--publish'));
  const composed = composedBuilderArguments('build:win:updates', forwarded);
  assert.deepEqual(publishModes(composed), ['never']);
  assert.equal(parseBuilderArguments(composed).publish, 'never');
  const winIndex = composed.indexOf('--win');
  assert.deepEqual(composed.slice(winIndex, winIndex + 5), [
    '--win',
    'nsis',
    'zip',
    '--x64',
    '-c.forceCodeSigning=false',
  ]);
  assert.ok(!buildArguments.some((argument) => argument.includes('signExecutable')));
  assert.ok(!buildArguments.includes('-c.win.signAndEditExecutable=false'));
  const desktopTsconfig = JSON.parse(
    readFileSync(new URL('../app/packages/desktop/tsconfig.json', import.meta.url), 'utf8'),
  );
  assert.equal(desktopTsconfig.compilerOptions.tsBuildInfoFile, './dist/.tsbuildinfo');
  const root = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
  // Legacy installers were removed with the legacy app (legacy-retirement Phase 7);
  // the foundation packaging command is the only unsigned path.
  assert.equal(root.scripts['release:desktop:unsigned'], undefined);
  assert.equal(
    root.scripts['foundation:package:windows:unsigned'],
    'node scripts/package-foundation-windows.mjs',
  );
});
function packagingFixture(t) {
  const f = preparedSourceMapFixture(t);
  const base = join(f.stage, 'app');
  mkdirSync(join(base, 'packages/desktop'), { recursive: true });
  mkdirSync(join(base, 'node_modules'), { recursive: true });
  // The candidate refuses to build unless the desktop package, the app release
  // file and the lock carry the same version.
  const lock = {
    lockfileVersion: 3,
    packages: {
      'node_modules/example': { version: '1' },
      'packages/desktop': { name: '@getpaseo/desktop', version: '0.1.1' },
    },
  };
  writeFileSync(join(base, 'package-lock.json'), JSON.stringify(lock));
  writeFileSync(join(base, 'node_modules/.package-lock.json'), JSON.stringify(lock));
  writeFileSync(
    join(base, 'packages/desktop/package.json'),
    JSON.stringify({ name: '@getpaseo/desktop', version: '0.1.1' }),
  );
  mkdirSync(join(base, 'packages/app'), { recursive: true });
  writeFileSync(
    join(base, 'packages/app/amble-version.json'),
    JSON.stringify({ version: '0.1.1', androidVersionCode: 8001 }),
  );
  writeFileSync(
    join(base, 'packages/desktop/electron-builder.yml'),
    'appId: net.lyrestudio.lyre.desktop\n  executableName: Amble\n  executableName: Amble\n  executableName: amble-desktop\npublish: null\nafterPack: ./scripts/after-pack.js\n',
  );
  mkdirSync(join(f.stage, 'scripts'), { recursive: true });
  for (const file of [
    'lib/foundation-desktop-candidate.mjs',
    'package-foundation-windows.mjs',
    'lib/foundation-build-diagnostics.mjs',
    'audit-release-payload.mjs',
    'audit-packaged-personal-data.mjs',
    'lib/packaged-personal-data.cjs',
    'lib/native-bundle-source-map-policy.cjs',
    'check-desktop-package.mjs',
    'foundation-release-helpers.mjs',
    'check-paseo-updates.mjs',
    'bump-foundation-version.mjs',
    '../app/packages/desktop/e2e/packaged-image-smoke.js',
    '../app/packages/desktop/e2e/packaged-image-probe.cjs',
    '../app/packages/desktop/scripts/windows-signing.cjs',
  ]) {
    mkdirSync(dirname(join(f.stage, 'scripts', file)), { recursive: true });
    writeFileSync(join(f.stage, 'scripts', file), readFileSync(new URL(file, import.meta.url)));
  }
  f.git(['add', '.']);
  f.git([
    '-c',
    'user.name=Candidate Test',
    '-c',
    'user.email=candidate@example.invalid',
    'commit',
    '-qm',
    'candidate inputs',
  ]);
  f.commit = f.git(['rev-parse', 'HEAD']);
  const files = f
    .git(['ls-files'])
    .split('\n')
    .map((path) => {
      const data = readFileSync(join(f.stage, path));
      return { path, type: 'file', bytes: data.length, sha256: hash(data) };
    });
  const data = JSON.stringify({ schemaVersion: 1, commit: f.commit, files });
  writeFileSync(f.manifest, data);
  f.manifestSha256 = hash(data);
  f.evidence = join(f.root, 'evidence');
  return f;
}
test(
  'requires actual smoke success before audit and rejects post-build source drift',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' || privateOnlySkip },
  async (t) => {
    const { executeCandidate } = await import('./package-foundation-windows.mjs');
    const missing = packagingFixture(t);
    let audits = 0;
    assert.throws(
      () =>
        executeCandidate(missing, {
          runBuild: (_program, args, options) => {
            assert.equal(options.env.PASEO_DESKTOP_SMOKE, '1');
            assert.ok(args.at(-1).endsWith('--win nsis zip --x64 -c.forceCodeSigning=false'));
            assert.ok(!args.at(-1).includes('--publish'));
            return { status: 0, stdout: 'Packaged desktop smoke passed:' };
          },
          audit: () => {
            audits++;
          },
        }),
      /mandatory smoke/,
    );
    assert.equal(audits, 0);
    const changed = packagingFixture(t);
    assert.throws(
      () =>
        executeCandidate(changed, {
          runBuild: () => {
            writeFileSync(join(changed.stage, 'source.js'), 'changed during build');
            return {
              status: 0,
              stdout:
                'Packaged desktop smoke passed:\nPackaged image smoke passed: win32/validated; text=usable; cleanup=complete',
            };
          },
          audit: () => {
            audits++;
          },
        }),
      /dirty/,
    );
    assert.equal(audits, 0);
  },
);

test('rejects nested prepared dependency links escaping stage and accepts internal workspace links with cycles', (t) => {
  const f = fixture(t);
  const modules = join(f.stage, 'app/node_modules');
  mkdirSync(modules, { recursive: true });
  const outside = join(f.root, 'live-source');
  mkdirSync(outside);
  writeFileSync(join(outside, 'index.js'), 'outside candidate');
  const link = join(modules, 'workspace');
  symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => verifyFrozenSource(f), /input link escapes/);
  // Remove the verified link itself, never recursively traverse its target.
  unlinkSync(link);
  symlinkSync(f.stage, link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(verifyFrozenSource(f).sourceFiles, 2);
});

test(
  'shared Windows runner retains its native command, candidate lock and source-pinned acceptance record',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' || privateOnlySkip },
  async (t) => {
    const { executeCandidate } = await import('./package-foundation-windows.mjs');
    const f = packagingFixture(t);
    const lock = join(f.stage, '.git/amble-desktop-candidate.lock');
    let builds = 0;
    const deps = {
      runBuild: (command, args, options) => {
        builds++;
        assert.equal(command, 'cmd.exe');
        assert.deepEqual(args.slice(0, 3), ['/d', '/s', '/c']);
        assert.ok(args.at(-1).endsWith('--win nsis zip --x64 -c.forceCodeSigning=false'));
        assert.ok(!args.at(-1).includes('--publish'));
        assert.equal(options.env.PASEO_DESKTOP_SMOKE, '1');
        assert.equal(options.env.CSC_IDENTITY_AUTO_DISCOVERY, 'false');
        assert.equal(options.env.APP_VARIANT, 'production');
        assert.equal(existsSync(lock), true);
        assert.throws(() => executeCandidate(f, deps), /EEXIST/);
        return {
          status: 0,
          stdout:
            'Packaged desktop smoke passed:\nPackaged image smoke passed: win32/validated; text=usable; cleanup=complete',
        };
      },
      audit: () => ({ signing: 'NotSigned', fixture: true }),
    };
    executeCandidate(f, deps);
    assert.equal(builds, 1);
    assert.equal(existsSync(lock), false);
    const record = JSON.parse(readFileSync(join(f.evidence, 'candidate.json')));
    assert.equal(record.source.commit, f.commit);
    assert.equal(record.source.manifestSha256, f.manifestSha256);
    assert.equal(record.candidate.signing, 'NotSigned');
    assert.equal(record.publication, 'never');
    assert.equal(record.installation, 'not performed');
    assert.throws(() => executeCandidate(f, deps), /new evidence directory/);
    assert.equal(builds, 1);
  },
);

function snapshotSourceMapFixture(f) {
  f.git(['add', '-A']);
  f.git([
    '-c',
    'user.name=Candidate Test',
    '-c',
    'user.email=candidate@example.invalid',
    'commit',
    '-qm',
    'isolated source-map tooling contracts',
  ]);
  f.commit = f.git(['rev-parse', 'HEAD']);
  const files = f
    .git(['ls-files'])
    .split('\n')
    .map((path) => {
      const full = join(f.stage, path);
      const type = lstatSync(full).isSymbolicLink() ? 'symlink' : 'file';
      const bytes = type === 'symlink' ? Buffer.from(readlinkSync(full)) : readFileSync(full);
      return { path, type, bytes: bytes.length, sha256: hash(bytes) };
    });
  const data = JSON.stringify({ schemaVersion: 1, commit: f.commit, files });
  writeFileSync(f.manifest, data);
  f.manifestSha256 = hash(data);
}

function preparedSourceMapFixture(t, install = true) {
  const f = fixture(t);
  const policy = realpathSync(new URL('./lib/source-map-policy', import.meta.url));
  f.policy = join(f.stage, 'scripts/lib/source-map-policy');
  cpSync(policy, f.policy, {
    recursive: true,
    filter: (path) => !path.slice(policy.length).split(/[\\/]/).includes('node_modules'),
  });
  writeFileSync(
    join(f.stage, '.gitignore'),
    '*.ignored\n/scripts/lib/source-map-policy/tooling/node_modules/\n',
  );
  snapshotSourceMapFixture(f);
  f.modules = join(f.policy, 'tooling/node_modules');
  if (install) {
    const lock = JSON.parse(readFileSync(join(f.policy, 'tooling/package-lock.json'), 'utf8'));
    const source = createRequire(
      new URL('./lib/source-map-policy/tooling/package.json', import.meta.url),
    );
    for (const path of Object.keys(lock.packages).filter(Boolean)) {
      const name = path.slice('node_modules/'.length);
      cpSync(realpathSync(dirname(source.resolve(`${name}/package.json`))), join(f.modules, name), {
        recursive: true,
      });
    }
  }
  return f;
}

test('accepts only the declared frozen isolated parser with its locked physical providers', (t) => {
  const f = preparedSourceMapFixture(t);
  assert.ok(verifyFrozenSource(f).sourceFiles > 2);
});

test('rejects a declared isolated parser when the prepared tools are entirely missing', (t) => {
  const f = preparedSourceMapFixture(t, false);
  assert.throws(() => verifyFrozenSource(f), /SOURCE_MAP_PREPARED_TOOLING_MISSING/);
});

test('rejects a missing installed isolated parser dependency', (t) => {
  const f = preparedSourceMapFixture(t);
  rmSync(join(f.modules, 'acorn-jsx'), { recursive: true });
  assert.throws(() => verifyFrozenSource(f), /ENOENT|SOURCE_MAP_TOOLING_PACKAGE_INVENTORY/);
});

test('rejects wrong installed parser metadata rather than trusting package presence', (t) => {
  const f = preparedSourceMapFixture(t);
  const path = join(f.modules, 'acorn/package.json');
  const metadata = JSON.parse(readFileSync(path, 'utf8'));
  writeFileSync(path, JSON.stringify({ ...metadata, version: '0.0.0' }));
  assert.throws(() => verifyFrozenSource(f), /SOURCE_MAP_PROVIDER_VERSION/);
});

test('requires the isolated dependency lock to be part of the actual frozen tree', (t) => {
  const f = preparedSourceMapFixture(t);
  rmSync(join(f.policy, 'tooling/package-lock.json'));
  snapshotSourceMapFixture(f);
  assert.throws(() => verifyFrozenSource(f), /SOURCE_MAP_TOOLING_NOT_FROZEN/);
});

test('rejects a frozen parser declaration and lock that disagree', (t) => {
  const f = preparedSourceMapFixture(t);
  const path = join(f.policy, 'tooling/package-lock.json');
  const lock = JSON.parse(readFileSync(path, 'utf8'));
  lock.packages[''].dependencies.acorn = '0.0.0';
  writeFileSync(path, JSON.stringify(lock));
  snapshotSourceMapFixture(f);
  assert.throws(() => verifyFrozenSource(f), /SOURCE_MAP_TOOLING_LOCK_MISMATCH/);
});

test('retains the existing frozen Hermes runtime asset check', (t) => {
  const f = preparedSourceMapFixture(t);
  const path = join(f.modules, 'hermes-parser/dist/index.js');
  writeFileSync(path, readFileSync(path, 'utf8') + '\n// changed runtime fixture\n');
  assert.throws(() => verifyFrozenSource(f), /SOURCE_MAP_PROVIDER_ASSET/);
});

test('rejects isolated tooling links that escape before loading a provider', (t) => {
  const f = preparedSourceMapFixture(t);
  const outside = join(f.root, 'outside-acorn');
  renameSync(join(f.modules, 'acorn'), outside);
  symlinkSync(outside, join(f.modules, 'acorn'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => verifyFrozenSource(f), /input link escapes/);
});

test('does not admit unrelated ignored node_modules paths beside the declared tooling', (t) => {
  const f = preparedSourceMapFixture(t);
  const path = join(f.policy, 'unrelated/node_modules/extra.ignored');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, 'undeclared source');
  assert.throws(() => verifyFrozenSource(f), /Additional non-generated.*extra\.ignored/);
});

test('does not admit an isolated tooling directory without frozen contracts', (t) => {
  const f = fixture(t);
  const path = join(f.stage, 'scripts/lib/source-map-policy/tooling/node_modules/extra.ignored');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, 'undeclared source');
  assert.throws(() => verifyFrozenSource(f), /SOURCE_MAP_TOOLING_NOT_FROZEN/);
});

test('rejects a frozen contained contract symlink before loading its unbound policy', (t) => {
  const f = preparedSourceMapFixture(t);
  const contract = join(f.policy, 'index.cjs');
  const marker = join(f.modules, 'acorn/marker-policy.cjs');
  writeFileSync(marker, "throw new Error('UNBOUND_POLICY_MUST_NOT_LOAD');\n");
  rmSync(contract);
  f.git(['config', 'core.symlinks', 'true']);
  symlinkSync('tooling/node_modules/acorn/marker-policy.cjs', contract, 'file');
  snapshotSourceMapFixture(f);
  assert.match(
    f.git(['ls-tree', 'HEAD', '--', 'scripts/lib/source-map-policy/index.cjs']),
    /^120000 blob /,
  );
  const entry = JSON.parse(readFileSync(f.manifest, 'utf8')).files.find(
    (row) => row.path === 'scripts/lib/source-map-policy/index.cjs',
  );
  assert.equal(entry.type, 'symlink');
  assert.equal(entry.sha256, hash(Buffer.from(readlinkSync(contract))));
  assert.throws(() => verifyFrozenSource(f), /SOURCE_MAP_TOOLING_NOT_FROZEN/);
});

test(
  'rejects a frozen candidate helper that differs from the auditor control',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' || privateOnlySkip },
  async (t) => {
    const { executeCandidate } = await import('./package-foundation-windows.mjs');
    const f = packagingFixture(t);
    const helper = join(f.stage, 'scripts/lib/native-bundle-source-map-policy.cjs');
    writeFileSync(helper, readFileSync(helper, 'utf8') + '\n// different frozen helper\n');
    snapshotSourceMapFixture(f);
    assert.ok(verifyFrozenSource(f).sourceFiles > 2);
    let builds = 0;
    assert.throws(
      () =>
        executeCandidate(f, {
          runBuild: () => {
            builds++;
            return {
              status: 0,
              stdout:
                'Packaged desktop smoke passed:\nPackaged image smoke passed: win32/validated; text=usable; cleanup=complete',
            };
          },
          audit: () => ({ signing: 'NotSigned', fixture: true }),
        }),
      /Candidate tooling differs from frozen source/,
    );
    assert.equal(builds, 0);
  },
);
