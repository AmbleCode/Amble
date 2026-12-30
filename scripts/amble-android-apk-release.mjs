import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Direct-download APK channel naming. The versioned producer name stays private
// evidence; the public release carries one stable name per architecture, the same
// contract the macOS DMGs use in docs/releases/permanent-download-links.md.
export const PUBLIC_APK_NAME = 'Amble-Foundation-android-arm64.apk';
export const PUBLIC_CHECKSUM_NAME = 'SHA256SUMS-android.txt';
export const PUBLIC_WEAR_APK_NAME = 'Amble-Foundation-wear-os.apk';
export const PUBLIC_WEAR_CHECKSUM_NAME = 'SHA256SUMS-wear-os.txt';
export const APPLICATION_ID = 'net.lyrestudio.lyre';

export const publicApkName = () => PUBLIC_APK_NAME;
export const producerApkName = (version) => `Amble-Foundation-${version}-android-arm64.apk`;
export const producerWearApkName = (version) => `Amble-Foundation-${version}-wear-os.apk`;

export function parseReleaseTag(tag) {
  const match = /^v(\d+\.\d+\.\d+)$/.exec(tag ?? '');
  assert.ok(match, 'Release tag must be a stable vX.Y.Z tag on the public releases repository.');
  return match[1];
}

export function verifyReleaseVersion({ tag, version, desktopVersion, appVersion }) {
  const tagVersion = parseReleaseTag(tag);
  assert.match(version ?? '', /^\d+\.\d+\.\d+$/, 'APK release version must be X.Y.Z.');
  assert.equal(version, tagVersion, 'APK version differs from the release tag.');
  assert.equal(desktopVersion, version, 'Desktop package version differs from the release.');
  assert.equal(appVersion, version, 'Mobile app version differs from the release.');
  return version;
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function parseChecksums(text) {
  const entries = new Map();
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const match = /^([a-f0-9]{64}) {2}([^/\\]+)$/.exec(line);
    assert.ok(match, 'Signed checksum manifest has an unexpected line.');
    assert.ok(!entries.has(match[2]), 'Signed checksum manifest repeats a file.');
    entries.set(match[2], match[1]);
  }
  return entries;
}

function readVersions(repository = '.') {
  const desktop = JSON.parse(
    readFileSync(join(repository, 'app/packages/desktop/package.json'), 'utf8'),
  );
  const app = JSON.parse(
    readFileSync(join(repository, 'app/packages/app/amble-version.json'), 'utf8'),
  );
  return { desktopVersion: desktop.version, appVersion: app.version };
}

export function planRelease({ repository = '.', tag }) {
  const { desktopVersion, appVersion } = readVersions(repository);
  const version = verifyReleaseVersion({ tag, version: appVersion, desktopVersion, appVersion });
  return {
    tag,
    version,
    producer: producerApkName(version),
    asset: publicApkName(),
    checksums: PUBLIC_CHECKSUM_NAME,
    abi: 'arm64-v8a',
    applicationId: APPLICATION_ID,
  };
}

export function stageApkRelease({ signedDirectory, outputDirectory, version, tag }) {
  assert.ok(existsSync(signedDirectory), 'Signed artifact directory is missing.');
  assert.ok(!existsSync(outputDirectory), 'Staged output directory must be new.');
  const producer = producerApkName(version);
  const receipt = JSON.parse(readFileSync(join(signedDirectory, 'signing.json'), 'utf8'));
  assert.equal(receipt.version, version, 'Signed receipt version differs from the release.');
  assert.equal(receipt.applicationId, APPLICATION_ID, 'Signed package identity changed.');
  assert.match(receipt.certificateSha256 ?? '', /^[a-f0-9]{64}$/);
  assert.notEqual(
    receipt.keyEnvironmentPrefix,
    'ANDROID_',
    'The direct-download APK must not reuse the Play upload signing identity.',
  );

  const sums = parseChecksums(readFileSync(join(signedDirectory, 'SHA256SUMS.txt'), 'utf8'));
  const signedBytes = (producer) => {
    assert.ok(sums.has(producer), 'Signed checksum manifest does not name the produced APK.');
    const apkPath = join(signedDirectory, producer);
    assert.ok(existsSync(apkPath), 'Signed APK is missing.');
    assert.ok(statSync(apkPath).isFile(), 'Signed APK must be an ordinary file.');
    assert.equal(
      sha256(readFileSync(apkPath)),
      sums.get(producer),
      'Signed APK digest differs from its manifest.',
    );
    return apkPath;
  };
  // Both are checked before anything is staged.
  const apps = [
    [signedBytes(producerApkName(version)), PUBLIC_APK_NAME, PUBLIC_CHECKSUM_NAME],
    [signedBytes(producerWearApkName(version)), PUBLIC_WEAR_APK_NAME, PUBLIC_WEAR_CHECKSUM_NAME],
  ];

  mkdirSync(outputDirectory);
  const [published, wear] = apps.map(([source, name, checksums]) => {
    copyFileSync(source, join(outputDirectory, name));
    const bytes = readFileSync(join(outputDirectory, name));
    assert.equal(sha256(bytes), sha256(readFileSync(source)), 'Public copy differs from the signed APK.');
    writeFileSync(join(outputDirectory, checksums), `${sha256(bytes)}  ${name}\n`);
    return bytes;
  });

  return {
    tag,
    version,
    assets: [
      PUBLIC_APK_NAME,
      PUBLIC_CHECKSUM_NAME,
      PUBLIC_WEAR_APK_NAME,
      PUBLIC_WEAR_CHECKSUM_NAME,
    ],
    wearSha256: sha256(wear),
    apk: PUBLIC_APK_NAME,
    bytes: published.length,
    sha256: sha256(published),
    certificateSha256: receipt.certificateSha256,
    keyEnvironmentPrefix: receipt.keyEnvironmentPrefix ?? null,
    applicationId: receipt.applicationId,
  };
}

function argument(args, name) {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  assert.ok(value && !value.startsWith('--'), `${name} needs a value.`);
  return value;
}

function main() {
  const [command, ...args] = process.argv.slice(2);
  switch (command) {
    case 'check': {
      const tag = argument(args, '--tag');
      const repository = argument(args, '--repository') ?? '.';
      const plan = planRelease({ repository, tag });
      process.stdout.write(
        [
          `version=${plan.version}`,
          `tag=${plan.tag}`,
          `producer=${plan.producer}`,
          `apk=${plan.asset}`,
          `checksums=${plan.checksums}`,
        ].join('\n') + '\n',
      );
      break;
    }
    case 'stage': {
      const signedDirectory = argument(args, '--signed');
      const outputDirectory = argument(args, '--output');
      const version = argument(args, '--version');
      const tag = argument(args, '--tag');
      assert.ok(signedDirectory && outputDirectory && version && tag, 'stage needs four inputs.');
      const result = stageApkRelease({ signedDirectory, outputDirectory, version, tag });
      const files = readdirSync(outputDirectory).sort();
      assert.deepEqual(files, [...result.assets].sort(), 'Staged output has unexpected files.');
      process.stdout.write(`${JSON.stringify(result)}\n`);
      break;
    }
    default:
      throw new Error('Use check --tag <vX.Y.Z> or stage --signed <dir> --output <dir>.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main();
  } catch (error) {
    console.error(`AMBLE_APK_RELEASE_FAILED: ${error.message}`);
    process.exitCode = 1;
  }
}
