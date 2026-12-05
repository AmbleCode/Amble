import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  assertReleaseRepository,
  isReleaseRepository,
  RELEASE_REPOSITORY,
} from './release-repository.mjs';

test('admits the release repository only while public', () => {
  assert.equal(isReleaseRepository(RELEASE_REPOSITORY, false), true);
  assert.equal(isReleaseRepository(RELEASE_REPOSITORY, true), false);
  assert.equal(isReleaseRepository(RELEASE_REPOSITORY, undefined), false);
});

test('refuses forks, mirrors and lookalikes', () => {
  for (const name of ['someone/Amble', 'AmbleCode/amble', 'AmbleCode/Amble-fork', '', undefined]) {
    assert.equal(isReleaseRepository(name, false), false);
    assert.throws(() => assertReleaseRepository({ GITHUB_REPOSITORY: name }, false));
  }
});

test('reads visibility from the event payload', () => {
  const dir = mkdtempSync(join(tmpdir(), 'release-repository-'));
  const event = join(dir, 'event.json');
  writeFileSync(event, JSON.stringify({ repository: { private: false } }));
  const env = { GITHUB_REPOSITORY: RELEASE_REPOSITORY, GITHUB_EVENT_PATH: event };
  assert.equal(assertReleaseRepository(env), RELEASE_REPOSITORY);
  writeFileSync(event, JSON.stringify({ repository: { private: true } }));
  assert.throws(() => assertReleaseRepository(env));
});

test('mobile releases build main in the release repository with aligned stable versions', async () => {
  const { validateMobileRelease } = await import('./release-repository.mjs');
  const env = {
    GITHUB_REPOSITORY: RELEASE_REPOSITORY,
    GITHUB_EVENT_NAME: 'push',
    GITHUB_REF: 'refs/heads/main',
    GITHUB_SHA: 'a'.repeat(40),
  };
  assert.deepEqual(validateMobileRelease(env, '0.2.4', '0.2.4'), {
    version: '0.2.4',
    commit: 'a'.repeat(40),
    tag: 'mobile-v0.2.4',
  });
  assert.ok(validateMobileRelease({ ...env, GITHUB_EVENT_NAME: 'workflow_dispatch' }, '0.2.4', '0.2.4'));
  for (const change of [
    { GITHUB_REPOSITORY: 'someone/Amble' },
    { GITHUB_EVENT_NAME: 'pull_request' },
    { GITHUB_REF: 'refs/heads/feature' },
    { GITHUB_REF: 'refs/tags/mobile-v0.2.4' },
    { GITHUB_SHA: 'main' },
  ])
    assert.throws(() => validateMobileRelease({ ...env, ...change }, '0.2.4', '0.2.4'));
  assert.throws(() => validateMobileRelease(env, '0.2.4', '0.2.3'), /differ/);
  assert.throws(() => validateMobileRelease(env, '0.2.4-test', '0.2.4-test'));
});
