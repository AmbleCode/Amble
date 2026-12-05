import assert from 'node:assert/strict';
import { X509Certificate } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openAndroidZip } from './audit-foundation-android-payload.mjs';
import { regular } from './lib/foundation-android-candidate.mjs';
import { sha256 } from './lib/foundation-desktop-candidate.mjs';
import { isSupportedAndroidDisplayVersion } from './prepare-foundation-android-test.mjs';

// The prefix names a signing identity's inputs. The Play upload lane keeps the
// historical ANDROID_ names; the direct-download APK lane passes AMBLE_APK_ so a
// release key and an upload key can never be read from the same variables.
export const DEFAULT_SIGNING_ENV_PREFIX = 'ANDROID_';

export function validateSigningPrefix(prefix) {
  assert.match(
    prefix ?? '',
    /^[A-Z0-9_]+$/,
    'Signing input prefix must be upper-case letters, digits or underscores.',
  );
  return prefix;
}

const fingerprint = (value) => {
  assert.match(value ?? '', /^(?:[a-fA-F0-9]{64}|(?:[a-fA-F0-9]{2}:){31}[a-fA-F0-9]{2})$/);
  return value.replaceAll(':', '').toLowerCase();
};
export function validateSigningInputs(env, prefix = DEFAULT_SIGNING_ENV_PREFIX) {
  validateSigningPrefix(prefix);
  const input = (name) => env[`${prefix}${name}`];
  for (const key of ['KEYSTORE_BASE64', 'KEYSTORE_PASSWORD', 'KEY_ALIAS', 'KEY_PASSWORD'])
    assert.ok(input(key), `Missing signing input: ${prefix}${key}`);
  assert.match(input('KEY_ALIAS'), /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
  assert.ok(!/\s/.test(input('KEY_ALIAS')));
  assert.match(input('KEYSTORE_BASE64'), /^[A-Za-z0-9+/]+={0,2}$/);
  assert.ok(input('KEYSTORE_BASE64').length < 60_000, 'Keystore exceeds environment secret limit.');
  assert.ok(input('SIGNING_CERT_SHA256'), `Missing signing input: ${prefix}SIGNING_CERT_SHA256`);
  return fingerprint(input('SIGNING_CERT_SHA256'));
}

// Signatures may add metadata; every original application entry must retain its bytes.
export function compareSignedPayload(unsigned, signed) {
  const original = openAndroidZip(unsigned);
  try {
    const result = openAndroidZip(signed, { allowSigningBlock: true });
    try {
      const entries = new Map(result.entries.map((entry) => [entry.name, entry]));
      for (const entry of original.entries) {
        if (entry.name === 'META-INF/MANIFEST.MF') continue; // jarsigner rewrites its digest table.
        assert.ok(entries.has(entry.name), 'Signing removed a payload entry.');
        assert.ok(
          original.read(entry).equals(result.read(entries.get(entry.name))),
          'Signing changed application payload.',
        );
      }
      const originals = new Set(original.entries.map((entry) => entry.name));
      for (const entry of result.entries)
        assert.ok(
          originals.has(entry.name) ||
            /^META-INF\/(?:MANIFEST\.MF|LYRE\.(?:SF|RSA|DSA|EC))$/.test(entry.name),
          'Unexpected entry added during signing.',
        );
      return { bytes: result.size, sha256: result.sha256() };
    } finally {
      result.close();
    }
  } finally {
    original.close();
  }
}

export function verifyApkCertificate(output, expected) {
  const matches = [
    ...output.matchAll(/^Signer #\d+ certificate SHA-256 digest: ([a-fA-F0-9]+)\s*$/gm),
  ];
  assert.equal(matches.length, 1, 'Expected exactly one APK signer.');
  assert.equal(
    fingerprint(matches[0][1]),
    fingerprint(expected),
    'APK signer differs from intended certificate.',
  );
}

export function signAndroid(
  {
    input,
    output,
    temporary,
    commit,
    version,
    sdk,
    javaHome,
    envPrefix = DEFAULT_SIGNING_ENV_PREFIX,
  },
  env = process.env,
  run = spawnSync,
) {
  assert.ok(['win32', 'linux', 'darwin'].includes(process.platform), 'Unsupported signing host.');
  const prefix = validateSigningPrefix(envPrefix);
  const signingInput = (name) => env[`${prefix}${name}`];
  const expected = validateSigningInputs(env, prefix);
  assert.match(commit, /^[a-f0-9]{40}$/);
  assert.ok(isSupportedAndroidDisplayVersion(version), 'Unsupported Android release version.');
  assert.ok(!existsSync(output) && !existsSync(temporary), 'Signing directories must be new.');
  assert.deepEqual(readdirSync(input).sort(), [
    'app-release-unsigned.apk',
    'app-release.aab',
    'unsigned.json',
  ]);
  regular(join(input, 'unsigned.json'));
  const receipt = JSON.parse(readFileSync(join(input, 'unsigned.json')));
  assert.equal(receipt.commit, commit);
  assert.equal(receipt.version, version);
  assert.equal(receipt.applicationId, 'net.lyrestudio.lyre');
  assert.deepEqual(receipt.artifacts.map((file) => file.name).sort(), [
    'app-release-unsigned.apk',
    'app-release.aab',
  ]);
  for (const file of receipt.artifacts) {
    regular(join(input, file.name), 2 * 1024 ** 3);
    const data = readFileSync(join(input, file.name));
    assert.equal(data.length, file.bytes);
    assert.equal(sha256(data), file.sha256, 'Unsigned artifact digest mismatch.');
  }
  mkdirSync(temporary, { mode: 0o700 });
  try {
    const keystore = join(temporary, 'release.keystore');
    writeFileSync(keystore, Buffer.from(signingInput('KEYSTORE_BASE64'), 'base64'), {
      flag: 'wx',
      mode: 0o600,
    });
    const childEnv = {
      PATH: env.PATH,
      JAVA_HOME: javaHome,
      LANG: 'C.UTF-8',
      ...(process.platform === 'win32'
        ? { SystemRoot: env.SystemRoot, TEMP: env.TEMP, TMP: env.TMP }
        : {}),
      ANDROID_KEYSTORE_PASSWORD: signingInput('KEYSTORE_PASSWORD'),
      ANDROID_KEY_PASSWORD: signingInput('KEY_PASSWORD'),
    };
    const execute = (command, args) => {
      const result = run(command, args, {
        env: childEnv,
        encoding: 'utf8',
        maxBuffer: 8 * 1024 ** 2,
        windowsHide: true,
      });
      // Do not print or retain tool output containing keystore details.
      assert.ok(
        !result.error && result.status === 0,
        'Android signing or verification tool failed.',
      );
      return result.stdout ?? '';
    };
    const javaTool = (name) =>
      join(javaHome, 'bin', name + (process.platform === 'win32' ? '.exe' : ''));
    const cert = new X509Certificate(
      execute(javaTool('keytool'), [
        '-exportcert',
        '-rfc',
        '-keystore',
        keystore,
        '-alias',
        signingInput('KEY_ALIAS'),
        '-storepass:env',
        'ANDROID_KEYSTORE_PASSWORD',
      ]),
    );
    assert.equal(
      fingerprint(cert.fingerprint256),
      expected,
      'Keystore certificate differs from intended signer.',
    );
    assert.ok(!/CN=Android Debug/i.test(cert.subject), 'Debug signer forbidden.');
    assert.ok(
      Date.parse(cert.validTo) > Date.now() && Date.parse(cert.validFrom) <= Date.now(),
      'Signing certificate is not currently valid.',
    );
    assert.equal(
      cert.publicKey.asymmetricKeyType,
      'rsa',
      'Android signing requires the configured RSA key.',
    );
    const apksigner = ['-jar', join(sdk, 'build-tools/36.0.0/lib/apksigner.jar')];
    const zipalign = join(
      sdk,
      'build-tools/36.0.0',
      process.platform === 'win32' ? 'zipalign.exe' : 'zipalign',
    );
    const apk = join(temporary, `Amble-Foundation-${version}-android-arm64.apk`);
    const aab = join(temporary, `Amble-Foundation-${version}-android-arm64.aab`);
    const unsignedApk = join(input, 'app-release-unsigned.apk');
    const unsignedAab = join(input, 'app-release.aab');
    execute(javaTool('java'), [
      ...apksigner,
      'sign',
      '--ks',
      keystore,
      '--ks-key-alias',
      signingInput('KEY_ALIAS'),
      '--ks-pass',
      'env:ANDROID_KEYSTORE_PASSWORD',
      '--key-pass',
      'env:ANDROID_KEY_PASSWORD',
      '--v1-signing-enabled',
      'false',
      '--v2-signing-enabled',
      'true',
      '--v3-signing-enabled',
      'true',
      '--v4-signing-enabled',
      'false',
      '--out',
      apk,
      unsignedApk,
    ]);
    verifyApkCertificate(
      execute(javaTool('java'), [...apksigner, 'verify', '--verbose', '--print-certs', apk]),
      expected,
    );
    execute(zipalign, ['-c', '-P', '16', '4', apk]);
    execute(javaTool('jarsigner'), [
      '-keystore',
      keystore,
      '-storepass:env',
      'ANDROID_KEYSTORE_PASSWORD',
      '-keypass:env',
      'ANDROID_KEY_PASSWORD',
      '-digestalg',
      'SHA-256',
      '-sigalg',
      'SHA256withRSA',
      '-sigfile',
      'LYRE',
      '-signedjar',
      aab,
      unsignedAab,
      signingInput('KEY_ALIAS'),
    ]);
    // Supplying the pinned keystore/alias trusts this self-signed Android certificate,
    // while strict verification still rejects unsigned entries or another signing key.
    execute(javaTool('jarsigner'), [
      '-verify',
      '-strict',
      '-keystore',
      keystore,
      '-storepass:env',
      'ANDROID_KEYSTORE_PASSWORD',
      aab,
      signingInput('KEY_ALIAS'),
    ]);
    const artifacts = [
      { name: basename(apk), ...compareSignedPayload(unsignedApk, apk) },
      { name: basename(aab), ...compareSignedPayload(unsignedAab, aab) },
    ];
    mkdirSync(output);
    for (const artifact of artifacts)
      copyFileSync(join(temporary, artifact.name), join(output, artifact.name));
    writeFileSync(
      join(output, 'SHA256SUMS.txt'),
      artifacts.map((file) => `${file.sha256}  ${file.name}`).join('\n') + '\n',
    );
    writeFileSync(
      join(output, 'signing.json'),
      JSON.stringify(
        {
          commit,
          version,
          applicationId: receipt.applicationId,
          certificateSha256: expected,
          keyEnvironmentPrefix: prefix,
          artifacts,
          publication: 'never',
          installation: 'not performed',
          readyForDistribution: false,
          aabPurpose: 'Play upload; Play App Signing chooses the distributed APK signer',
        },
        null,
        2,
      ),
    );
    return artifacts;
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    signAndroid({
      input: process.env.ANDROID_UNSIGNED,
      output: process.env.ANDROID_SIGNED,
      temporary: join(process.env.RUNNER_TEMP, 'amble-android-signing'),
      commit: process.env.GITHUB_SHA,
      version: process.env.VERSION,
      sdk: process.env.ANDROID_HOME,
      javaHome: process.env.JAVA_HOME,
      envPrefix: process.env.ANDROID_SIGNING_ENV_PREFIX || DEFAULT_SIGNING_ENV_PREFIX,
    });
    console.log('Android signatures and unchanged application payload verified.');
  } catch {
    console.error('ANDROID_SIGNING_FAILED: no signed candidate accepted.');
    process.exitCode = 1;
  }
}
