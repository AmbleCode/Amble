// Select immutable artifact IDs from this run after every producer gate succeeds.
// A failed-jobs-only rerun retains successful outputs from an earlier attempt.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertReleaseRepository } from './lib/release-repository.mjs';

// Within one attempt the signed Windows artifact wins over an unsigned one.
const producers = {
  windows: ['signed-windows-x64', 'experimental-windows-x64'],
  macos_arm64: ['signed-macos-arm64'],
  macos_x64: ['signed-macos-x64'],
  linux: ['release-linux-x64'],
};

export function selectDesktopArtifacts(artifacts, { commit, runId, attempt, buildMacos = true }) {
  assert.equal(typeof buildMacos, 'boolean', 'Expected an explicit boolean Mac selection.');
  assert.match(commit ?? '', /^[a-f0-9]{40}$/u, 'Expected the exact source commit.');
  assert.ok(Number.isSafeInteger(runId) && runId > 0, 'Expected the current workflow run ID.');
  assert.ok(Number.isSafeInteger(attempt) && attempt > 0, 'Expected the current run attempt.');
  const selected = {};
  let windowsSigned = false;
  for (const [key, prefixes] of Object.entries(producers)) {
    if (!buildMacos && key.startsWith('macos_')) continue;
    const patterns = prefixes.map((prefix) => new RegExp(`^${prefix}-${commit}-([1-9][0-9]*)$`, 'u'));
    const candidates = artifacts
      .flatMap((artifact) => {
        const match = patterns.map((pattern) => pattern.exec(artifact.name)).find(Boolean);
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
    // A rerun can leave a newer artifact beside an older one. Only the newest
    // attempt is eligible, and exactly one producer may have written it.
    const newest = candidates[0].producedAttempt;
    const newestCandidates = candidates.filter((candidate) => candidate.producedAttempt === newest);
    assert.equal(newestCandidates.length, 1, `Ambiguous ${key} artifact attempt.`);
    const chosen = newestCandidates[0];
    // Do not fall back to older bytes when the newest producer output expired.
    assert.equal(chosen.artifact.expired, false, `The latest ${key} artifact has expired.`);
    assert.ok(
      Number.isSafeInteger(chosen.artifact.id) && chosen.artifact.id > 0,
      `Invalid ${key} artifact ID.`,
    );
    selected[key] = chosen.artifact.id;
    if (key === 'windows') windowsSigned = chosen.artifact.name.startsWith('signed-windows-x64-');
  }
  return { selected, windowsSigned };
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
  assert.ok(
    ['true', 'false'].includes(process.env.REQUIRE_WINDOWS_SIGNED ?? 'false'),
    'REQUIRE_WINDOWS_SIGNED must be true or false.',
  );
  if (process.env.REQUIRE_WINDOWS_SIGNED === 'true' && !selected.windowsSigned) {
    throw new Error('This release requires a signed Windows artifact and none was produced.');
  }
  for (const [name, id] of Object.entries(selected.selected)) console.log(`${name}=${id}`);
  console.log(`windows_signed=${selected.windowsSigned}`);
}
