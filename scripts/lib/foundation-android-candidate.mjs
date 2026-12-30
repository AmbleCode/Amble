import assert from 'node:assert/strict';
import { lstatSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { sha256, legalNames, verifyFrozenSource } from './foundation-desktop-candidate.mjs';
import ambleProduct from '../../app/packages/app/amble-product.cjs';

const { isValidAmblePlayVersionCode } = ambleProduct;

export const appPath = 'app/packages/app';
export const abiCodes = { 'armeabi-v7a': 1, 'arm64-v8a': 2, x86: 3, x86_64: 4 };
export const engineeringBundlerBlock =
  '\n// Amble isolated engineering build: bound Metro workers and resolve the entry against the app.\n' +
  '// Gradle emits an app-relative entry; Expo Metro resolves relative entries from the workspace root.\n' +
  '// Expensive optimization of the large validation bundle exceeds the qualified local memory budget.\n' +
  '// Keep production bytecode, source maps and native release shrinking; bound the compiler with -O0.\n' +
  'react {\n' +
  '    extraPackagerArgs.addAll(["--max-workers", "1", "--entry-file", entryFile.get().asFile.absolutePath])\n' +
  '    hermesFlags = ["-O0", "-output-source-map"]\n' +
  '}\n';

export function configureEngineeringBundler(stage) {
  const root = join(stage, appPath, 'android');
  assert.ok(lstatSync(root).isDirectory() && !lstatSync(root).isSymbolicLink());
  const file = join(root, 'app/build.gradle');
  regular(file);
  assert.ok(inside(realpathSync(root), realpathSync(file)), 'Native Gradle input escapes staging.');
  const content = readFileSync(file, 'utf8');
  assert.ok(
    !content.includes(engineeringBundlerBlock),
    'Engineering bundler adjustment already present.',
  );
  writeFileSync(file, content + engineeringBundlerBlock);
}
export function inside(parent, child) {
  const path = relative(parent, child);
  return path === '' || (!path.startsWith('..') && !isAbsolute(path));
}
export function regular(file, max = 128 * 1024 ** 2) {
  const stat = lstatSync(file);
  assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.size <= max, 'Invalid regular input.');
  return stat;
}
function output(path) {
  return /^(?:\.gradle|build|app\/build|wear\/build|\.cxx|app\/\.cxx)(?:\/|$)/.test(path);
}

// Only these local modules produced native outputs in the reviewed Android build.
// Source siblings and other modules retain the complete frozen-source inventory.
export const moduleOutputRoots = new Set([
  `${appPath}/modules/amble-client-preview/android/build`,
  `${appPath}/modules/amble-watch-companion/android/build`,
  `${appPath}/modules/amble-wake/android/build`,
  `${appPath}/modules/paseo-compression/android/build`,
  `${appPath}/modules/paseo-diff-prototype/android/build`,
  `${appPath}/modules/paseo-diff-prototype/android/.cxx`,
  `${appPath}/modules/paseo-native-trace/android/build`,
  `${appPath}/modules/paseo-scroll/android/build`,
  'app/packages/expo-two-way-audio/android/build',
  `${appPath}/modules/paseo-display-metrics/android/build`,
  `${appPath}/modules/paseo-hardware-keyboard/android/build`,
  `${appPath}/modules/paseo-press-feedback/android/build`,
  `${appPath}/modules/paseo-saved-state/android/build`,
  `${appPath}/modules/paseo-terminal/android/build`,
  `${appPath}/modules/paseo-window-layout/android/build`,
  'app/packages/react-native-enriched-markdown/android/build',
]);

function verifyModuleOutput(path, root) {
  if (!moduleOutputRoots.has(path)) return false;
  assert.ok(lstatSync(root).isDirectory() && !lstatSync(root).isSymbolicLink());
  root = realpathSync(root);
  let entries = 0;
  function walk(directory) {
    for (const name of readdirSync(directory)) {
      assert.ok(
        !/[\\:]/.test(name) && ![...name].some((char) => char.codePointAt(0) < 32),
        'Invalid native path.',
      );
      const full = join(directory, name);
      const stat = lstatSync(full);
      assert.ok(++entries <= 500_000, 'Native inventory entry bound exceeded.');
      assert.ok(
        !stat.isSymbolicLink() && inside(root, realpathSync(full)),
        'Native links forbidden.',
      );
      assert.ok(!/\.(?:keystore|jks|p12|pfx|pem|key)$/i.test(name), 'Signing input forbidden.');
      if (stat.isDirectory()) walk(full);
      else assert.ok(stat.isFile(), 'Unsupported native input.');
    }
  }
  walk(root);
  return true;
}

// Never trust .gitignore. Native inputs are regular files, bounded and complete;
// only fixed Gradle/CMake output roots are admitted after the first capture.
export function inventoryAndroid(root, { allowBuildOutputs = false } = {}) {
  assert.ok(lstatSync(root).isDirectory() && !lstatSync(root).isSymbolicLink());
  root = realpathSync(root);
  const files = [];
  let entries = 0;
  let bytes = 0;
  function walk(directory, prefix = '', generated = false) {
    for (const name of readdirSync(directory).sort()) {
      assert.ok(
        !/[\\:]/.test(name) && ![...name].some((char) => char.codePointAt(0) < 32),
        'Invalid native path.',
      );
      const path = prefix + name;
      const full = join(directory, name);
      const stat = lstatSync(full);
      assert.ok(++entries <= 500_000, 'Native inventory entry bound exceeded.');
      assert.ok(
        !stat.isSymbolicLink() && inside(root, realpathSync(full)),
        'Native links forbidden.',
      );
      const generatedEntry = generated || output(path);
      assert.ok(!generatedEntry || allowBuildOutputs, 'Native build output predates capture.');
      assert.ok(!/\.(?:keystore|jks|p12|pfx|pem|key)$/i.test(path), 'Signing input forbidden.');
      if (stat.isDirectory()) walk(full, path + '/', generatedEntry);
      else {
        assert.ok(stat.isFile(), 'Unsupported native input.');
        if (generatedEntry) continue;
        regular(full);
        bytes += stat.size;
        assert.ok(
          bytes <= 256 * 1024 ** 2 && files.length < 20_000,
          'Native source bound exceeded.',
        );
        files.push({ path, bytes: stat.size, sha256: sha256(readFileSync(full)) });
      }
    }
  }
  walk(root);
  assert.ok(files.length, 'Native input inventory is empty.');
  return files;
}

export function expectedAndroid(sourcePreflight, abi) {
  assert.ok(Object.hasOwn(abiCodes, abi), 'Explicit supported Android ABI required.');
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-beta\.[1-9]\d*)?$/.exec(
    sourcePreflight.nativeVersionSource,
  );
  assert.ok(match, 'Unsupported native version.');
  const [major, minor, patch] = match.slice(1).map(Number);
  assert.ok(minor <= 999 && patch <= 999, 'Unsupported native version range.');
  const base = major * 1_000_000 + minor * 1_000 + patch;
  assert.ok(Number.isSafeInteger(base) && base > 0 && base * 10 + 9 <= 2_100_000_000);
  // Display identity remains bounded independently of the Play upload counter.
  const display = /^(\d+)\.(\d+)\.(\d+)$/.exec(sourcePreflight.displayVersion);
  assert.ok(display, 'Unsupported Amble display version.');
  const [displayMajor, displayMinor, displayPatch] = display.slice(1).map(Number);
  assert.ok(displayMinor <= 999 && displayPatch <= 999, 'Unsupported Amble version range.');
  const displayBase = displayMajor * 1_000_000 + displayMinor * 1_000 + displayPatch;
  assert.ok(
    Number.isSafeInteger(displayBase) && displayBase > 0 && displayBase * 10 + 9 <= 2_100_000_000,
  );
  const play = sourcePreflight.playVersionCode;
  assert.ok(isValidAmblePlayVersionCode(play), 'Invalid Play upload version code.');
  return {
    applicationId: sourcePreflight.applicationId,
    versionName: sourcePreflight.displayVersion,
    versionCode: sourcePreflight.distribution === 'fdroid' ? base * 10 + abiCodes[abi] : play,
    baseVersionCode: sourcePreflight.distribution === 'fdroid' ? base : play,
    minSdk: 29,
    targetSdk: 36,
    distribution: sourcePreflight.distribution,
    abi,
  };
}

// The generated template writes either `signingConfig x` or `signingConfig = x`; the Amble plugin accepts both.
export function releaseSigningValue(releaseBlock) {
  return releaseBlock.match(/^[ \t]+signingConfig[ \t]*=?[ \t]*(\S+)[ \t]*$/m)?.[1];
}

export function auditGeneratedAndroid(stage, expected) {
  const root = join(stage, appPath, 'android');
  const gradle = readFileSync(join(root, 'app/build.gradle'), 'utf8');
  assert.ok(
    gradle.endsWith(engineeringBundlerBlock) && gradle.split(engineeringBundlerBlock).length === 2,
    'Required engineering Metro worker bound missing.',
  );
  assert.match(
    gradle,
    new RegExp(`\\bapplicationId\\s+["']${expected.applicationId.replaceAll('.', '\\.')}["']`),
  );
  assert.match(gradle, new RegExp(`\\bversionCode\\s+${expected.baseVersionCode}\\b`));
  assert.match(
    gradle,
    new RegExp(`\\bversionName\\s+["']${expected.versionName.replaceAll('.', '\\.')}["']`),
  );
  const blocks = [
    ...gradle.matchAll(/^([ \t]+)release[ \t]*\{[ \t]*\r?\n([\s\S]*?)^\1\}[ \t]*$/gm),
  ];
  assert.equal(blocks.length, 1, 'Unknown native release template.');
  assert.ok(!/[{}]/.test(blocks[0][2]), 'Nested native release template.');
  assert.equal((blocks[0][2].match(/\bsigningConfig\b/g) ?? []).length, 1);
  const releaseSigning = releaseSigningValue(blocks[0][2]);
  assert.ok(releaseSigning, 'Unknown native release signing line.');
  assert.ok(
    ['null', 'ambleUploadSigning'].includes(releaseSigning),
    'Release must be unsigned or use the Amble upload signer.',
  );
  const legal = join(root, 'app/src/main/assets/legal');
  assert.deepEqual(readdirSync(legal).sort(), [...legalNames].sort());
  for (const name of legalNames) {
    const source = join(stage, appPath, 'assets/legal', name);
    const generated = join(legal, name);
    regular(source);
    regular(generated);
    assert.ok(
      readFileSync(source).equals(readFileSync(generated)),
      'Generated legal bytes differ.',
    );
  }
  if (expected.distribution === 'fdroid') {
    assert.match(
      gradle,
      /android\.defaultConfig\.versionCode\s*=\s*android\.defaultConfig\.versionCode\s*\*\s*10\s*\+\s*paseoAbiVersionCode/,
    );
    const overlay = JSON.parse(readFileSync(join(root, 'fdroid-autolinking/package.json')));
    assert.ok(overlay.expo.autolinking.android.exclude.includes('expo-iap'));
  }
  return {
    releaseSigning: releaseSigning === 'null' ? 'unsigned' : 'amble-upload',
    legalFiles: legalNames.length,
    metroWorkers: 1,
  };
}

export function captureAndroidInputs(stage, source, expected) {
  const files = inventoryAndroid(join(stage, appPath, 'android'));
  const audit = auditGeneratedAndroid(stage, expected);
  return {
    schemaVersion: 1,
    purpose: 'engineering-derived-inputs',
    commit: source.commit,
    sourceManifestSha256: source.manifestSha256,
    expected,
    audit,
    files,
  };
}

export function verifyAndroidSource(options, derived, digest, { allowBuildOutputs = false } = {}) {
  assert.equal(
    sha256(Buffer.from(JSON.stringify(derived))),
    digest,
    'Derived inventory digest differs.',
  );
  assert.equal(derived.schemaVersion, 1);
  assert.equal(derived.purpose, 'engineering-derived-inputs');
  assert.equal(derived.commit, options.commit);
  assert.equal(derived.sourceManifestSha256, options.manifestSha256);
  let inspected = false;
  const source = verifyFrozenSource(options, undefined, {
    verifyAndroidBuildOutput: allowBuildOutputs ? verifyModuleOutput : undefined,
    verifyAndroidInputs(root) {
      inspected = true;
      assert.deepEqual(
        inventoryAndroid(root, { allowBuildOutputs }),
        derived.files,
        'Native source changed after capture.',
      );
    },
  });
  assert.ok(inspected, 'Derived Android tree is missing.');
  return source;
}
