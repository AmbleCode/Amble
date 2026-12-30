import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  PUBLIC_APK_NAME,
  PUBLIC_CHECKSUM_NAME,
  PUBLIC_WEAR_APK_NAME,
  PUBLIC_WEAR_CHECKSUM_NAME,
  producerWearApkName,
  parseReleaseTag,
  planRelease,
  producerApkName,
  stageApkRelease,
  verifyReleaseVersion,
} from './amble-android-apk-release.mjs';

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

function signedFixture(root, version) {
  const signed = join(root, 'signed');
  mkdirSync(signed, { recursive: true });
  const apk = Buffer.from('reviewed review-fixture apk bytes');
  const producer = producerApkName(version);
  writeFileSync(join(signed, producer), apk);
  writeFileSync(join(signed, producer.replace('.apk', '.aab')), Buffer.from('aab'));
  const wear = producerWearApkName(version);
  writeFileSync(join(signed, wear), Buffer.from('wear apk bytes'));
  writeFileSync(
    join(signed, 'SHA256SUMS.txt'),
    `${digest(apk)}  ${producer}\n${digest(Buffer.from('aab'))}  ${producer.replace('.apk', '.aab')}\n${digest(Buffer.from('wear apk bytes'))}  ${wear}\n`,
  );
  writeFileSync(
    join(signed, 'signing.json'),
    JSON.stringify({
      version,
      applicationId: 'net.lyrestudio.lyre',
      certificateSha256: 'a'.repeat(64),
      keyEnvironmentPrefix: 'AMBLE_APK_',
      artifacts: [],
    }),
  );
  return signed;
}

test('a public APK release requires one stable tag aligned with every shipped version', () => {
  assert.equal(parseReleaseTag('v0.2.2'), '0.2.2');
  assert.throws(() => parseReleaseTag('0.2.2'), /stable vX\.Y\.Z/);
  assert.throws(() => parseReleaseTag('v0.2.2-beta.1'), /stable vX\.Y\.Z/);
  assert.equal(
    verifyReleaseVersion({
      tag: 'v0.2.2',
      version: '0.2.2',
      desktopVersion: '0.2.2',
      appVersion: '0.2.2',
    }),
    '0.2.2',
  );
  assert.throws(
    () =>
      verifyReleaseVersion({
        tag: 'v0.2.2',
        version: '0.2.2',
        desktopVersion: '0.2.1',
        appVersion: '0.2.2',
      }),
    /Desktop package version differs/,
  );
  assert.throws(
    () =>
      verifyReleaseVersion({
        tag: 'v0.2.3',
        version: '0.2.2',
        desktopVersion: '0.2.2',
        appVersion: '0.2.2',
      }),
    /differs from the release tag/,
  );
});

const repository = join(import.meta.dirname, '..');
const shippedVersion = JSON.parse(
  readFileSync(join(repository, 'app/packages/app/amble-version.json'), 'utf8'),
).version;

test('the plan reads the shipped versions and names one stable public asset', () => {
  const plan = planRelease({ repository, tag: `v${shippedVersion}` });
  assert.equal(plan.version, shippedVersion);
  assert.equal(plan.asset, 'Amble-Foundation-android-arm64.apk');
  assert.equal(plan.checksums, 'SHA256SUMS-android.txt');
  assert.equal(plan.producer, `Amble-Foundation-${shippedVersion}-android-arm64.apk`);
  assert.equal(plan.applicationId, 'net.lyrestudio.lyre');
});

test('staging copies exact signed bytes under the public name and writes their digest', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'amble-apk-release-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const signed = signedFixture(root, shippedVersion);
  const output = join(root, 'upload');
  const result = stageApkRelease({
    signedDirectory: signed,
    outputDirectory: output,
    version: shippedVersion,
    tag: `v${shippedVersion}`,
  });
  assert.deepEqual(
    result.assets.sort(),
    [PUBLIC_APK_NAME, PUBLIC_CHECKSUM_NAME, PUBLIC_WEAR_APK_NAME, PUBLIC_WEAR_CHECKSUM_NAME].sort(),
  );
  assert.equal(
    readFileSync(join(output, PUBLIC_WEAR_CHECKSUM_NAME), 'utf8'),
    `${digest(Buffer.from('wear apk bytes'))}  ${PUBLIC_WEAR_APK_NAME}\n`,
  );
  assert.equal(result.sha256, digest(Buffer.from('reviewed review-fixture apk bytes')));
  assert.equal(result.keyEnvironmentPrefix, 'AMBLE_APK_');
  assert.equal(
    readFileSync(join(output, PUBLIC_CHECKSUM_NAME), 'utf8'),
    `${result.sha256}  ${PUBLIC_APK_NAME}\n`,
  );
});

test('staging rejects a changed APK, a missing receipt and a reused directory', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'amble-apk-release-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const signed = signedFixture(root, shippedVersion);
  writeFileSync(
    join(signed, producerApkName(shippedVersion)),
    Buffer.from('changed after signing'),
  );
  assert.throws(
    () =>
      stageApkRelease({
        signedDirectory: signed,
        outputDirectory: join(root, 'upload'),
        version: shippedVersion,
        tag: `v${shippedVersion}`,
      }),
    /differs from its manifest/,
  );

  const clean = signedFixture(join(root, 'second'), shippedVersion);
  rmSync(join(clean, 'signing.json'));
  assert.throws(
    () =>
      stageApkRelease({
        signedDirectory: clean,
        outputDirectory: join(root, 'upload-two'),
        version: shippedVersion,
        tag: `v${shippedVersion}`,
      }),
    /ENOENT/,
  );

  const third = signedFixture(join(root, 'third'), shippedVersion);
  const reused = join(root, 'upload-three');
  mkdirSync(reused);
  assert.throws(
    () =>
      stageApkRelease({
        signedDirectory: third,
        outputDirectory: reused,
        version: shippedVersion,
        tag: `v${shippedVersion}`,
      }),
    /must be new/,
  );
});
