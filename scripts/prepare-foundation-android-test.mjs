import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const app = 'app/packages/app';
const legalDocuments = [
  'third-party-notices.txt',
  'PASEO-LICENSE.txt',
  'Orca-LICENSE.txt',
  'OpenDots-LICENSE.txt',
  'expo-two-way-audio-LICENSE.txt',
  'astro-LICENSE.txt',
  'DeskPad-LICENSE.txt',
  'HeadTTS-English-LICENSE.txt',
  'CMUdict-NOTICE.txt',
  'third-party-notices.generated.txt',
];
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** The exact private cross-device build is distinct from ordinary three-part releases. */
export function isSupportedAndroidDisplayVersion(value) {
  return typeof value === 'string' && (/^\d+\.\d+\.\d+$/.test(value) || value === '0.1.3.5');
}

export function parseArguments(args) {
  const options = {};
  const flags = { '--source': 'source', '--distribution': 'distribution' };
  for (let index = 0; index < args.length; index += 2) {
    const key = flags[args[index]];
    const value = args[index + 1];
    if (!key || !value || value.startsWith('--') || options[key]) {
      throw new Error(
        'Use --source CHECKOUT --distribution play|fdroid for source-only preflight.',
      );
    }
    options[key] = value;
  }
  if (!options.source || !['play', 'fdroid'].includes(options.distribution)) {
    throw new Error('An explicit source checkout and play|fdroid distribution are required.');
  }
  return options;
}

// Fixed source reads only: no Expo evaluation, dotenv, EAS, SDK, Gradle, keystore or device access.
// This is a source guard and input fingerprint, not a native or frozen-candidate audit.
export function preflight({ source, distribution }, read = readFileSync) {
  assert.ok(
    source && ['play', 'fdroid'].includes(distribution),
    'Invalid source preflight options.',
  );
  const inputs = [];
  const bytes = (name) => {
    const content = Buffer.from(read(join(source, name)));
    inputs.push({ path: name, bytes: content.length, sha256: sha256(content) });
    return content;
  };
  const text = (name) => bytes(`${app}/${name}`).toString('utf8');
  const config = text('app.config.js');
  const identity = text('amble-product.cjs');
  const signing = text('plugins/with-android-release-compatibility.js');
  const fdroid = text('plugins/with-fdroid-autolinking.js');
  const legalPlugin = text('plugins/with-legal-assets.js');
  const pkg = JSON.parse(text('package.json'));
  const display = JSON.parse(text('amble-version.json'));
  const lock = JSON.parse(bytes('app/package-lock.json').toString('utf8'));
  assert.ok(
    isSupportedAndroidDisplayVersion(display.version),
    'Review the Android display version.',
  );
  assert.match(
    identity,
    /const androidPackageId = development\s*\? "net.lyrestudio.lyre.debug"\s*:\s*"net.lyrestudio.lyre";/,
    'Review the independent Android production and debug identities.',
  );
  // The android block spreads the base config and sets the production package; extra keys may follow.
  assert.match(
    identity,
    /android:\s*\{\s*\.\.\.android,\s*package:\s*androidPackageId\b/,
    'Review the production identity and removed upstream ownership.',
  );
  for (const required of [
    'const { eas: _eas, ...extra } = expo.extra;',
    'const { owner: _owner, ...expo } = config.expo;',
  ]) {
    assert.ok(
      identity.includes(required),
      'Review the production identity and removed upstream ownership.',
    );
  }
  for (const required of [
    'export default applyAmbleIdentity({',
    'const appVariant = process.env.APP_VARIANT ?? "production";',
    'const isFdroidBuild = process.env.PASEO_FDROID_BUILD === "1";',
    'withAndroidReleaseCompatibility,',
    'withLegalAssets,',
    'purchasePlugins: [["expo-iap", { android: { store: "play" } }]]',
    'purchasePlugins: []',
    '...buildProfile.purchasePlugins,',
    'fdroidPlugins: [withFdroidAutolinking]',
  ]) {
    assert.ok(
      config.includes(required),
      'Review Android production, legal and distribution plugin wiring.',
    );
  }
  assert.ok(
    signing.includes('config.android?.package === "net.lyrestudio.lyre"') &&
      signing.includes('withAppBuildGradle') &&
      signing.includes('ANDROID_RELEASE_SIGNING_TEMPLATE_UNSUPPORTED'),
    'Review the production release signing guard.',
  );
  assert.ok(
    fdroid.includes('"expo-iap"') &&
      fdroid.includes('exclude: mergeUniqueStrings(android.exclude, EXCLUDED_ANDROID_MODULES)'),
    'F-Droid must retain its separate native IAP exclusion.',
  );
  assert.ok(
    legalPlugin.includes('copyLegalAssets') && legalPlugin.includes('"android"'),
    'Review Android legal asset generation.',
  );
  assert.equal(pkg.dependencies['expo-iap'], '6.5.1', 'Review the pinned native purchase SDK.');
  assert.equal(
    lock.packages['node_modules/expo-iap'].version,
    '6.5.1',
    'Review the locked native purchase SDK.',
  );
  assert.equal(
    lock.packages['packages/app'].dependencies['expo-iap'],
    pkg.dependencies['expo-iap'],
    'Native purchase dependency and lock disagree.',
  );

  const manifest = JSON.parse(text('assets/legal/manifest.json'));
  assert.equal(manifest.schemaVersion, 1, 'Invalid source legal manifest.');
  assert.equal(manifest.coverage, 'identified-components-only', 'Invalid source legal coverage.');
  assert.deepEqual(
    manifest.files.map((entry) => entry.file).sort(),
    [...legalDocuments].sort(),
    'Source legal inventory must contain the approved documents exactly once.',
  );
  for (const name of legalDocuments) {
    const entry = manifest.files.find((file) => file.file === name);
    const content = bytes(`${app}/assets/legal/${name}`);
    assert.equal(content.length, entry.bytes, 'Source legal byte count changed.');
    assert.equal(sha256(content), entry.sha256, 'Source legal digest changed.');
  }
  return {
    schemaVersion: 1,
    sourceOnly: true,
    frozenCandidate: false,
    buildPerformed: false,
    readyForDistribution: false,
    distribution,
    applicationId: 'net.lyrestudio.lyre',
    preservedDevelopmentId: 'net.lyrestudio.lyre.debug',
    displayVersion: display.version,
    nativeVersionSource: pkg.version,
    ...(display.androidVersionCode === undefined
      ? {}
      : { playVersionCode: display.androidVersionCode }),
    signing:
      'Generated template release defaults to unsigned; intended signer is not configured or verified.',
    nativeIap:
      distribution === 'play'
        ? 'Required; source SDK pin checked, native linking not verified.'
        : 'Excluded by the F-Droid source profile; not Play Billing acceptance.',
    generationEnvironment: {
      APP_VARIANT: 'production',
      PASEO_FDROID_BUILD: distribution === 'fdroid' ? '1' : '0',
      PASEO_PROFILE_BUILD: '0',
      EXPO_NO_DOTENV: '1',
    },
    legal: `${legalDocuments.length} source legal files checked; generated and packaged bytes/offline viewer remain unaudited.`,
    inputs,
    remaining: [
      'Reviewed integrated commit, independent release review and complete frozen-source manifest.',
      'Isolated native generation with pinned dependencies; generated Android output needs its own freeze/audit boundary.',
      'JDK/SDK/native build; inspect artifact ID, version, target API, ABI/page alignment, permissions and legal payload.',
      'Owned signing integration and artifact signer verification; unsigned output cannot be installed or submitted.',
      'Physical install/upgrade, pairing, preview, revocation and purchase acceptance on the intended signed artifact.',
      'Store account, configured services and unresolved source/policy gates in the mobile policy review.',
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    process.stdout.write(
      `${JSON.stringify(preflight(parseArguments(process.argv.slice(2))), null, 2)}\n`,
    );
  } catch {
    console.error(
      'ANDROID_SOURCE_PREFLIGHT_FAILED: review source inputs and explicit play|fdroid selection.',
    );
    process.exitCode = 1;
  }
}
