import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { safeReleaseFailure } from './foundation-non-apple-release.mjs';
import { validateSigningInputs } from './sign-foundation-android.mjs';

test('the iOS archive gets the heap its JS bundle needs', () => {
  const text = readFileSync(new URL('../.github/workflows/mobile-release.yml', import.meta.url), 'utf8');
  assert.ok(text.includes('NODE_OPTIONS=--max-old-space-size=6144 xcodebuild -workspace'));
});

test('a watch build runs the development network cleanup after Info.plist is written', () => {
  const configure = readFileSync(new URL('../config/apple/configure-ios.rb', import.meta.url), 'utf8');
  const block = configure.slice(configure.indexOf('Strip Local Network Keys') - 200);
  assert.ok(block.includes("if ENV['LYRE_WATCH_COMPANION'] == '1'"));
  assert.ok(block.includes("built_info = '$(TARGET_BUILD_DIR)/$(INFOPLIST_PATH)'"));
  assert.ok(block.includes('target.build_phases.move(strip, target.build_phases.count - 1)'));
});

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

test('restored Markdown grammars are accepted only when they equal the committed inventory', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { verifyPreparedGrammars, writePreparedInventory, vendorRelative, inventoryRelative } = await import(
    './lib/prepared-grammars.mjs'
  );
  const root = mkdtempSync(join(tmpdir(), 'grammar-inventory-'));
  try {
    const vendor = join(root, vendorRelative);
    mkdirSync(join(vendor, 'grammars/json'), { recursive: true });
    mkdirSync(join(vendor, 'tree-sitter/src'), { recursive: true });
    writeFileSync(join(vendor, 'grammars/json/parser.c'), 'parser');
    writeFileSync(join(vendor, 'grammars/.stamp'), 'stamp\n');
    writeFileSync(join(vendor, 'tree-sitter/src/lib.c'), 'runtime');
    mkdirSync(join(root, inventoryRelative, '..'), { recursive: true });
    assert.equal(writePreparedInventory(root), 3);
    assert.deepEqual(verifyPreparedGrammars(root, { required: true }), { present: true, files: 3 });
    writeFileSync(join(vendor, 'grammars/extra.c'), 'x');
    assert.throws(() => verifyPreparedGrammars(root), /differ from the committed inventory/);
    rmSync(join(vendor, 'grammars/extra.c'));
    writeFileSync(join(vendor, 'grammars/json/parser.c'), 'changed');
    assert.throws(() => verifyPreparedGrammars(root), /parser\.c/);
    writeFileSync(join(vendor, 'grammars/json/parser.c'), 'parser');
    rmSync(join(vendor, 'tree-sitter'), { recursive: true });
    assert.throws(() => verifyPreparedGrammars(root), /differ from the committed inventory/);
    rmSync(join(vendor, 'grammars'), { recursive: true });
    assert.deepEqual(verifyPreparedGrammars(root), { present: false, files: 0 });
    assert.throws(() => verifyPreparedGrammars(root, { required: true }), /not restored/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the committed grammar inventory covers the grammars and the runtime, and nothing else', async () => {
  const { readPreparedInventory, preparedRoots } = await import('./lib/prepared-grammars.mjs');
  const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  const { files } = readPreparedInventory(root);
  assert.ok(files.length > 100);
  assert.ok(files.every((file) => preparedRoots.some((name) => file.path.startsWith(name + '/'))));
  assert.ok(files.some((file) => file.path === 'grammars/.stamp'));
  assert.ok(files.some((file) => file.path === 'tree-sitter/src/lib.c'));
});

test('both mobile lanes install the locked Skia libraries before building', async () => {
  const { readFileSync } = await import('node:fs');
  for (const [file, build] of [
    ['.github/workflows/foundation-android-build.yml', 'foundation-non-apple-release.mjs android-build'],
    ['.github/workflows/mobile-release.yml', 'npm run build:app-deps'],
  ]) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    // In the iOS workflow only the build job itself is in scope.
    const lane = file.endsWith('mobile-release.yml') ? text.slice(text.indexOf('IOS_DISTRIBUTION: app-store')) : text;
    const skia = lane.indexOf('react-native-skia/scripts/install-libs.js');
    assert.ok(skia > 0, `${file} must install the Skia libraries`);
    assert.ok(skia < lane.indexOf(build), `${file} must install the Skia libraries before building`);
  }
});

test('the Linux packaged smoke is given the unpacked app folder, not the executable', () => {
  const text = readFileSync(new URL('../.github/workflows/foundation-desktop-release.yml', import.meta.url), 'utf8');
  assert.ok(text.includes('--app "packages/desktop/release/linux-unpacked"'));
});

test('desktop release lanes prepare their own packaging prerequisites', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (name) => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8');
  const release = read('foundation-desktop-release.yml');
  const tooling = release.indexOf('source-map-policy/tooling');
  assert.ok(tooling > 0 && tooling < release.indexOf('npm run build:desktop:linux:updates'));
  const mac = read('foundation-macos-test.yml');
  assert.ok(!mac.includes('gem install --no-document ruby-build'));
  assert.match(mac, /ruby_build_commit=[0-9a-f]{40}\n/);
});

test('the iOS build waits for the app type-check, which runs where it fits in memory', () => {
  const text = readFileSync(new URL('../.github/workflows/mobile-release.yml', import.meta.url), 'utf8');
  const job = text.slice(text.indexOf('  ios-types:'), text.indexOf('[plan, checks, ios-number, ios-types]'));
  assert.ok(job.includes('runs-on: ubuntu-24.04'));
  const server = job.indexOf('tsc -p tsconfig.server.json');
  assert.ok(server > 0 && server < job.indexOf('npm run typecheck --workspace=@getpaseo/app'));
  assert.ok(text.includes('needs: [plan, checks, ios-number, ios-types]'));
});

test('the Android Metro bundle gets the reviewed 8 GiB heap from the packager, not the workflow', async () => {
  const { readFileSync } = await import('node:fs');
  const text = readFileSync(new URL('./package-foundation-android.mjs', import.meta.url), 'utf8');
  assert.match(text, /NODE_OPTIONS: '--max-old-space-size=8192'/);
});

test('the desktop launcher is committed executable, so the packaged app can run it', () => {
  const entry = spawnSync('git', ['ls-files', '-s', 'app/packages/desktop/bin/paseo'], { encoding: 'utf8' });
  assert.match(entry.stdout, /^100755 /);
});

test('the Linux desktop export has the heap and worker limit its web bundle needs', async () => {
  const { readFileSync } = await import('node:fs');
  const text = readFileSync(new URL('../.github/workflows/foundation-desktop-release.yml', import.meta.url), 'utf8');
  assert.ok(text.includes("NODE_OPTIONS: '--max-old-space-size=8192'"));
  assert.ok(text.includes("LYRE_DESKTOP_EXPORT_MAX_WORKERS: '2'"));
});

test('post-build verification admits exactly the reviewed native module output folders', () => {
  const text = readFileSync(new URL('./lib/foundation-android-candidate.mjs', import.meta.url), 'utf8');
  const block = text.slice(text.indexOf('const moduleOutputRoots'), text.indexOf('function verifyModuleOutput'));
  const roots = [...block.matchAll(/(?:modules\/([a-z-]+)|app\/packages\/([a-z-]+))\/android\/(build|\.cxx)/g)].map(
    (match) => `${match[1] ?? match[2]}/${match[3]}`,
  );
  assert.deepEqual(roots.sort(), [
    'amble-client-preview/build',
    'amble-wake/build',
    'expo-two-way-audio/build',
    'paseo-diff-prototype/.cxx',
    'paseo-diff-prototype/build',
    'paseo-display-metrics/build',
    'paseo-hardware-keyboard/build',
    'paseo-native-trace/build',
    'paseo-press-feedback/build',
    'paseo-scroll/build',
    'paseo-terminal/build',
    'react-native-enriched-markdown/build',
  ]);
});

test('the signed Mac desktop build limits export workers and raises the heap', () => {
  const workflow = readFileSync('.github/workflows/foundation-macos-test.yml', 'utf8');
  const start = workflow.indexOf('name: Build Developer ID signed DMG and ZIP');
  assert.ok(start >= 0);
  const step = workflow.slice(start, workflow.indexOf('name: Notarize', start));
  assert.ok(step.includes("NODE_OPTIONS: '--max-old-space-size=8192'"));
  assert.ok(step.includes("LYRE_DESKTOP_EXPORT_MAX_WORKERS: '2'"));
});

test('the iOS app type-check runs single-threaded to stay within the runner memory', () => {
  const workflow = readFileSync('.github/workflows/mobile-release.yml', 'utf8');
  assert.ok(workflow.includes('npm run typecheck --workspace=@getpaseo/app -- --singleThreaded'));
});

test('the Mac image helper reads the Node headers beside the running Node install', () => {
  const script = readFileSync('app/packages/server/src/features/file-previews/image-input/build-native.mjs', 'utf8');
  assert.ok(script.includes('path.resolve(path.dirname(process.execPath), "../include/node")'));
});

test('the mobile Android signer receives the planned release version', () => {
  const workflow = readFileSync('.github/workflows/mobile-release.yml', 'utf8');
  const end = workflow.indexOf('run: node scripts/sign-foundation-android.mjs');
  const start = workflow.lastIndexOf('- name: Sign and verify exact audited Android artifacts', end);
  assert.ok(start >= 0 && end > start);
  assert.ok(workflow.slice(start, end).includes('VERSION: ${{ needs.plan.outputs.version }}'));
});

test('both Mac build steps let the packaging audit resolve the app modules', () => {
  const workflow = readFileSync('.github/workflows/foundation-macos-test.yml', 'utf8');
  for (const name of ['Build unsigned private DMG and ZIP', 'Build Developer ID signed DMG and ZIP']) {
    const start = workflow.indexOf('- name: ' + name);
    assert.ok(start >= 0);
    const step = workflow.slice(start, workflow.indexOf('run: |', start));
    assert.ok(step.includes('NODE_PATH: ${{ github.workspace }}/app/node_modules'), name);
  }
});

test('the Windows candidate build gets the web export memory settings', () => {
  const text = readFileSync(
    new URL('../.github/workflows/foundation-windows-test.yml', import.meta.url),
    'utf8',
  );
  assert.ok(text.includes("NODE_OPTIONS: '--max-old-space-size=8192'"));
  assert.ok(text.includes("LYRE_DESKTOP_EXPORT_MAX_WORKERS: '2'"));
});

test('the packaged image smoke uses the long form of the temporary directory', () => {
  const smoke = readFileSync('app/packages/desktop/e2e/packaged-image-smoke.js', 'utf8');
  assert.ok(smoke.includes('const temporaryParent = fs.realpathSync.native(os.tmpdir());'));
});

test('the bundled macOS Ruby is installed outside the runner home folder', () => {
  const mac = readFileSync(new URL('../.github/workflows/foundation-macos-test.yml', import.meta.url), 'utf8');
  assert.ok(mac.includes('ruby_prefix=/private/tmp/amble-ruby'));
  assert.ok(mac.includes('--ruby-dir "$ruby_prefix"'));
  assert.ok(!mac.includes('$RUNNER_TEMP/amble-ruby"'));
});

test('the macOS legal audit requires the same notices as the other desktop audits', async () => {
  const { legalNames } = await import('./lib/foundation-desktop-candidate.mjs');
  const mac = readFileSync(new URL('../.github/workflows/foundation-macos-test.yml', import.meta.url), 'utf8');
  const listed = mac.split('const names = [')[1].split('].sort();')[0];
  assert.deepEqual(listed.split(',').map((name) => name.slice(1, -1)).sort(), [...legalNames].sort());
});

test('the macOS notarization step hands over the key under names the script reads', () => {
  const workflow = readFileSync('.github/workflows/foundation-macos-test.yml', 'utf8');
  const script = readFileSync('scripts/notarize-macos-artifacts.mjs', 'utf8');
  const resolver = script.slice(script.indexOf('function resolveInputs'), script.indexOf('function requireFile'));
  const exported = [...workflow.matchAll(/export ([A-Z_]*ASC_[A-Z_]+)=/g)].map((match) => match[1]);
  assert.equal(exported.length, 3);
  for (const name of exported) assert.ok(resolver.includes(`'${name}'`), `${name} is not read`);
});
