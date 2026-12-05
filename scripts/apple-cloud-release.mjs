import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { captureSource, verifySource } from './foundation-apple-release.mjs';
import { RELEASE_REPOSITORY, validateMobileRelease } from './lib/release-repository.mjs';

export function validateCloudRelease(env, desktopVersion, mobileVersion) {
  assert.equal(env.GITHUB_REPOSITORY, RELEASE_REPOSITORY, 'Use Amble’s release repository.');
  assert.equal(
    env.GITHUB_EVENT_NAME,
    'workflow_dispatch',
    'Cloud releases must be started manually.',
  );
  const match = /^refs\/tags\/((?:apple|desktop)-v(\d+\.\d+\.\d+)(?:-test\.[1-9]\d*)?)$/.exec(
    env.GITHUB_REF ?? '',
  );
  assert.ok(match, 'Select a reviewed apple-vX.Y.Z, desktop-vX.Y.Z or matching -test.N tag.');
  assert.equal(match[2], desktopVersion, 'Tag and desktop version differ.');
  assert.equal(match[2], mobileVersion, 'Tag and mobile version differ.');
  assert.match(env.GITHUB_SHA ?? '', /^[a-f0-9]{40}$/);
  return { tag: match[1], version: match[2], commit: env.GITHUB_SHA };
}

export function validateCloudConfiguration(env) {
  assert.ok(
    ['ios', 'macos-arm64', 'macos-x64'].includes(env.APPLE_TARGET),
    'Choose exactly one Apple target.',
  );
  assert.match(env.APPLE_TEAM_ID ?? '', /^[A-Z0-9]{10}$/, 'Configure APPLE_TEAM_ID.');
  assert.match(
    env.SUPABASE_URL ?? '',
    /^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/,
    'Configure the public Supabase URL.',
  );
  assert.match(
    env.SUPABASE_PUBLISHABLE_KEY ?? '',
    /^sb_publishable_[A-Za-z0-9_-]+$/,
    'Use a public Supabase publishable key.',
  );
  const names =
    env.APPLE_TARGET === 'ios'
      ? [
          'IOS_DISTRIBUTION_P12_BASE64',
          'IOS_DISTRIBUTION_P12_PASSWORD',
          'IOS_APP_STORE_PROFILE_BASE64',
        ]
      : [
          'MAC_CSC_LINK',
          'MAC_CSC_KEY_PASSWORD',
          'ASC_API_KEY_BASE64',
          'ASC_API_KEY_ID',
          'ASC_API_ISSUER_ID',
        ];
  assert.ok(['true', 'false'].includes(env.UPLOAD_TESTFLIGHT ?? 'false'));
  if (env.UPLOAD_TESTFLIGHT === 'true') {
    assert.equal(env.APPLE_TARGET, 'ios', 'TestFlight upload requires the iOS target.');
    names.push('ASC_API_KEY_BASE64', 'ASC_API_KEY_ID', 'ASC_API_ISSUER_ID');
  }
  for (const name of new Set(names))
    assert.ok(env[name]?.trim(), `Configure ${name} in apple-signing.`);
  return {
    passed: true,
    target: env.APPLE_TARGET,
    credentials: 'present; validity checked on the Mac runner',
  };
}

export function main(command = process.argv[2], env = process.env) {
  const desktop = JSON.parse(readFileSync('app/packages/desktop/package.json'));
  const mobile = JSON.parse(readFileSync('app/packages/app/amble-version.json'));
  // The mobile lane releases from main; the manual Apple lane from a reviewed tag.
  const release =
    env.AMBLE_RELEASE_LANE === 'mobile'
      ? validateMobileRelease(env, mobile.version, desktop.version)
      : validateCloudRelease(env, desktop.version, mobile.version);
  if (command === 'check') process.stdout.write(`version=${release.version}\n`);
  else if (command === 'configuration')
    process.stdout.write(JSON.stringify(validateCloudConfiguration(env)) + '\n');
  else if (command === 'capture') captureSource(release.commit, join(env.EVIDENCE, 'source.json'));
  else if (command === 'verify-source')
    process.stdout.write(
      JSON.stringify(verifySource(release.commit, join(env.EVIDENCE, 'source.json'))) + '\n',
    );
  else throw new Error('Use check, configuration, capture or verify-source.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main();
  } catch (error) {
    // Assertion errors can contain credential values. Keep CLI diagnostics fixed.
    process.stderr.write(`${error.message.split('\n')[0]}\n`);
    process.exitCode = 1;
  }
}
