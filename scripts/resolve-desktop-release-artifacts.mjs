// Select immutable artifact IDs from this run after every producer gate succeeds.
// A failed-jobs-only rerun retains successful outputs from an earlier attempt.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertReleaseRepository } from './lib/release-repository.mjs';

const producers = {
  windows: 'experimental-windows-x64',
  macos_arm64: 'signed-macos-arm64',
  macos_x64: 'signed-macos-x64',
  linux: 'release-linux-x64',
};

export function selectDesktopArtifacts(artifacts, { commit, runId, attempt, buildMacos = true }) {
  assert.equal(typeof buildMacos, 'boolean', 'Expected an explicit boolean Mac selection.');
  assert.match(commit ?? '', /^[a-f0-9]{40}$/u, 'Expected the exact source commit.');
  assert.ok(Number.isSafeInteger(runId) && runId > 0, 'Expected the current workflow run ID.');
  assert.ok(Number.isSafeInteger(attempt) && attempt > 0, 'Expected the current run attempt.');
  const result = {};
  for (const [key, prefix] of Object.entries(producers)) {
    if (!buildMacos && key.startsWith('macos_')) continue;
    const pattern = new RegExp(`^${prefix}-${commit}-([1-9][0-9]*)$`, 'u');
    const candidates = artifacts
      .flatMap((artifact) => {
        const match = pattern.exec(artifact.name);
        if (!match) return [];
        const producedAttempt = Number(match[1]);
        if (!Number.isSafeInteger(producedAttempt) || producedAttempt > attempt) return [];
        assert.equal(artifact.workflow_run?.id, runId, `Unexpected workflow run for ${key}.`);
        assert.equal(
          artifact.workflow_run?.head_sha,
          commit,
          `Unexpected source commit for ${key}.`,
        );
        return [{ artifact, producedAttempt }];
      })
      .sort((left, right) => right.producedAttempt - left.producedAttempt);
    assert.ok(candidates.length > 0, `Missing same-run ${key} artifact for ${commit}.`);
    const selected = candidates[0];
    assert.ok(
      candidates.length === 1 || candidates[1].producedAttempt !== selected.producedAttempt,
      `Ambiguous ${key} artifact attempt.`,
    );
    // Do not fall back to older bytes when the newest producer output expired.
    assert.equal(selected.artifact.expired, false, `The latest ${key} artifact has expired.`);
    assert.ok(
      Number.isSafeInteger(selected.artifact.id) && selected.artifact.id > 0,
      `Invalid ${key} artifact ID.`,
    );
    result[key] = selected.artifact.id;
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const repository = assertReleaseRepository();
  assert.ok(
    ['true', 'false'].includes(process.env.BUILD_MACOS ?? 'true'),
    'BUILD_MACOS must be true or false.',
  );
  const runId = Number(process.env.GITHUB_RUN_ID);
  assert.ok(Number.isSafeInteger(runId) && runId > 0, 'Expected the current workflow run ID.');
  const pages = JSON.parse(
    execFileSync(
      'gh',
      [
        'api',
        '--paginate',
        '--slurp',
        `repos/${repository}/actions/runs/${runId}/artifacts?per_page=100`,
      ],
      { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
    ),
  );
  const selected = selectDesktopArtifacts(
    pages.flatMap((page) => page.artifacts),
    {
      commit: process.env.GITHUB_SHA,
      runId,
      attempt: Number(process.env.GITHUB_RUN_ATTEMPT),
      buildMacos: process.env.BUILD_MACOS !== 'false',
    },
  );
  for (const [name, id] of Object.entries(selected)) console.log(`${name}=${id}`);
}
