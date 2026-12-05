// The repository allowed to run Amble release lanes. Releases build, sign and publish in the public
// AmbleCode/Amble repository on free standard hosted runners (owner decision 2026-12-02,
// docs/releases/public-actions-releases.md). Forks, mirrors and copies are refused, and so is the
// repository itself if it ever stops being public.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export const RELEASE_REPOSITORY = 'AmbleCode/Amble';

export function isReleaseRepository(repository, isPrivate) {
  return repository === RELEASE_REPOSITORY && isPrivate === false;
}

function readEventPrivacy(env) {
  if (!env.GITHUB_EVENT_PATH) return undefined;
  return JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).repository?.private;
}

/**
 * The mobile lane (.github/workflows/mobile-release.yml) releases from main, not from a tag: a merged
 * stable version bump starts it, and it can be run again by hand. The source is the pushed or
 * dispatched main commit; the version is the aligned app version.
 */
export function validateMobileRelease(env, appVersion, desktopVersion) {
  assert.equal(env.GITHUB_REPOSITORY, RELEASE_REPOSITORY, 'Mobile releases run in the release repository.');
  assert.ok(
    ['push', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME),
    'Mobile releases start from a push to main or a manual run.',
  );
  assert.equal(env.GITHUB_REF, 'refs/heads/main', 'Mobile releases build main.');
  assert.match(env.GITHUB_SHA ?? '', /^[a-f0-9]{40}$/);
  assert.match(appVersion ?? '', /^\d+\.\d+\.\d+$/, 'Mobile releases need a stable app version.');
  assert.equal(appVersion, desktopVersion, 'Desktop and app versions differ.');
  return { version: appVersion, commit: env.GITHUB_SHA, tag: `mobile-v${appVersion}` };
}

/** Returns the release repository, or throws anywhere else. */
export function assertReleaseRepository(env = process.env, isPrivate = readEventPrivacy(env)) {
  const repository = env.GITHUB_REPOSITORY;
  assert.ok(
    isReleaseRepository(repository, isPrivate),
    `Release lanes run only in the public ${RELEASE_REPOSITORY} repository; this is ${repository ?? 'no repository'}.`,
  );
  return repository;
}
