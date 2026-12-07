import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { safeReleaseFailure } from './foundation-non-apple-release.mjs';
import { validateSigningInputs } from './sign-foundation-android.mjs';

test('Android producer/signing imports need no external CommonJS packages; ASAR inspection still does', () => {
  const script = `
    import assert from 'node:assert/strict';
    import Module, { isBuiltin } from 'node:module';
    import { isAbsolute } from 'node:path';
    const load = Module._load;
    Module._load = function(name, ...args) {
      if (!isBuiltin(name) && !name.startsWith('.') && !isAbsolute(name))
        throw new Error('EXTERNAL_PACKAGE_BLOCKED');
      return load.call(this, name, ...args);
    };
    await import(${JSON.stringify(new URL('./package-foundation-android.mjs', import.meta.url).href)});
    await import(${JSON.stringify(new URL('./sign-foundation-android.mjs', import.meta.url).href)});
    const { inspectDesktopArchive } = await import(${JSON.stringify(new URL('./check-desktop-package.mjs', import.meta.url).href)});
    assert.throws(() => inspectDesktopArchive('not-opened.asar'), /EXTERNAL_PACKAGE_BLOCKED/);
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...process.env, NODE_PATH: '' },
    encoding: 'utf8',
    timeout: 30_000,
    windowsHide: true,
  });
  assert.equal(result.status, 0, result.stderr);
});

test('Android build resolves staged dependencies and signing probes run before credential injection', () => {
  const build = readFileSync(
    new URL('../.github/workflows/foundation-android-build.yml', import.meta.url),
    'utf8',
  );
  assert.match(
    build,
    /NODE_PATH: \$\{\{ env\.STAGE \}\}\/app\/node_modules\s+run: node scripts\/foundation-non-apple-release\.mjs android-build/,
  );
  // The frozen-source check fails without the locked source-map tooling the other lanes prepare.
  const tooling = build.indexOf('npm ci --prefix ../scripts/lib/source-map-policy/tooling --ignore-scripts');
  assert.ok(tooling > 0 && tooling < build.indexOf('foundation-non-apple-release.mjs android-build'));
  const workflow = readFileSync(
    new URL('../.github/workflows/mobile-release.yml', import.meta.url),
    'utf8',
  );
  assert.match(
    workflow,
    /android-build:\n(?:.*\n)*?    uses: \.\/\.github\/workflows\/foundation-android-build\.yml/,
  );
  const signing = workflow.slice(workflow.indexOf('  android-sign:'));
  const probe = signing.indexOf('node --test scripts/android-release-preflight.test.mjs');
  assert.ok(probe > 0 && probe < signing.indexOf('ANDROID_KEYSTORE_BASE64:'));
});

test('a signing identity is read only from its own prefixed inputs', () => {
  const unprefixed = {
    KEYSTORE_BASE64: Buffer.from('disposable keystore bytes').toString('base64'),
    KEYSTORE_PASSWORD: 'store-password',
    KEY_PASSWORD: 'key-password',
    KEY_ALIAS: 'amble-apk',
    SIGNING_CERT_SHA256: 'c'.repeat(64),
  };
  const prefixed = (prefix) =>
    Object.fromEntries(Object.entries(unprefixed).map(([key, value]) => [prefix + key, value]));
  assert.equal(validateSigningInputs(prefixed('AMBLE_APK_'), 'AMBLE_APK_'), 'c'.repeat(64));
  assert.equal(validateSigningInputs(prefixed('ANDROID_'), 'ANDROID_'), 'c'.repeat(64));
  // A complete set under one prefix is never readable through the other.
  assert.throws(
    () => validateSigningInputs(prefixed('AMBLE_APK_'), 'ANDROID_'),
    /ANDROID_KEYSTORE_BASE64/,
  );
  assert.throws(
    () => validateSigningInputs(prefixed('ANDROID_'), 'AMBLE_APK_'),
    /AMBLE_APK_KEYSTORE_BASE64/,
  );
  assert.throws(() => validateSigningInputs(prefixed('AMBLE_APK_'), 'amble_apk_'), /upper-case/);
  assert.throws(() => validateSigningInputs({}, 'AMBLE_APK_'), /AMBLE_APK_KEYSTORE_BASE64/);
  assert.throws(
    () =>
      validateSigningInputs(
        { ...prefixed('AMBLE_APK_'), AMBLE_APK_SIGNING_CERT_SHA256: undefined },
        'AMBLE_APK_',
      ),
    /AMBLE_APK_SIGNING_CERT_SHA256/,
  );
});

test('safe release diagnostics expose fixed phase/error classes only', () => {
  const result = safeReleaseFailure('android-producer-import', {
    code: 'MODULE_NOT_FOUND',
    message: 'private value',
    stack: 'secret path',
  });
  assert.deepEqual(result, {
    code: 'NON_APPLE_RELEASE_FAILED',
    phase: 'android-producer-import',
    cause: 'MODULE_NOT_FOUND',
  });
  assert.deepEqual(safeReleaseFailure('secret phase', { code: 'secret code' }), {
    code: 'NON_APPLE_RELEASE_FAILED',
    phase: 'release-inputs',
    cause: 'UNCLASSIFIED',
  });
});

test('the CLI bin entry is committed executable, so installing dependencies leaves the frozen source clean', () => {
  const entry = spawnSync('git', ['ls-files', '-s', 'app/packages/cli/bin/paseo'], { encoding: 'utf8' });
  assert.match(entry.stdout, /^100755 /);
});

test('the Android source preflight accepts this repository, so a release build does not stop on a stale guard or legal manifest', async () => {
  const { preflight } = await import('./prepare-foundation-android-test.mjs');
  const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  assert.doesNotThrow(() => preflight({ source: root, distribution: 'play' }));
});

test('the generated release block audit reads both signingConfig spellings', async () => {
  const { releaseSigningValue } = await import('./lib/foundation-android-candidate.mjs');
  assert.equal(releaseSigningValue('    signingConfig = ambleUploadSigning\n'), 'ambleUploadSigning');
  assert.equal(releaseSigningValue('    signingConfig null\n'), 'null');
  assert.equal(releaseSigningValue('    signingConfig = signingConfigs.debug\n'), 'signingConfigs.debug');
  assert.equal(releaseSigningValue('    minifyEnabled true\n'), undefined);
});
