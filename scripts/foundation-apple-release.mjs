import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertPublicReleaseRepository, releaseRepository } from './foundation-release-helpers.mjs';
import { checkFoundationVersions } from './bump-foundation-version.mjs';
import { assertReleaseRepository, RELEASE_REPOSITORY } from './lib/release-repository.mjs';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

export function validateRelease(env, desktopVersion, mobileVersion) {
  assert.equal(env.GITHUB_REPOSITORY, RELEASE_REPOSITORY, 'Use Amble’s release repository.');
  assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch', 'Apple releases are manual.');
  const match = /^refs\/tags\/(apple-v(\d+\.\d+\.\d+)-test\.([1-9]\d*))$/.exec(
    env.GITHUB_REF ?? '',
  );
  assert.ok(match, 'Select a reviewed apple-vX.Y.Z-test.N tag when dispatching.');
  assert.equal(match[2], desktopVersion, 'Tag must match the desktop display version.');
  assert.equal(match[2], mobileVersion, 'Tag must match the mobile display version.');
  assert.match(env.GITHUB_SHA ?? '', /^[a-f0-9]{40}$/);
  return { tag: match[1], version: match[2], commit: env.GITHUB_SHA };
}

function sourceEntry(path) {
  const stat = lstatSync(path);
  const type = stat.isSymbolicLink() ? 'symlink' : 'file';
  assert.ok(stat.isFile() || stat.isSymbolicLink(), 'Unsupported source entry.');
  const bytes = type === 'symlink' ? Buffer.from(readlinkSync(path)) : readFileSync(path);
  return {
    path,
    type,
    bytes: bytes.length,
    sha256: sha256(bytes),
    executable: !!(stat.mode & 0o111),
  };
}

function sourceFiles() {
  return execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 32 * 1024 ** 2 })
    .split('\0')
    .filter(Boolean)
    .sort();
}

export function captureSource(commit, destination) {
  assert.equal(git('rev-parse', 'HEAD'), commit);
  assert.equal(git('rev-parse', '--abbrev-ref', 'HEAD'), 'HEAD');
  assert.equal(git('status', '--porcelain', '--untracked-files=all'), '', 'Use clean source.');
  const source = { schemaVersion: 1, commit, files: sourceFiles().map(sourceEntry) };
  const bytes = JSON.stringify(source, null, 2) + '\n';
  writeFileSync(destination, bytes, { flag: 'wx' });
  writeFileSync(destination + '.sha256', sha256(bytes) + '\n', { flag: 'wx' });
  return source;
}

export function verifySource(commit, manifest) {
  const bytes = readFileSync(manifest);
  assert.equal(sha256(bytes), readFileSync(manifest + '.sha256', 'utf8').trim());
  const source = JSON.parse(bytes);
  assert.equal(source.commit, commit);
  assert.equal(git('rev-parse', 'HEAD'), commit);
  assert.deepEqual(
    source.files.map((file) => file.path),
    sourceFiles(),
  );
  for (const file of source.files) assert.deepEqual(sourceEntry(file.path), file);
  assert.equal(git('diff', '--exit-code'), '');
  return { passed: true, commit, files: source.files.length };
}

export function expectedAssets(version) {
  assert.match(version, /^\d+\.\d+\.\d+$/);
  return {
    'mac-arm64': ['dmg', 'zip'].map((ext) => `Amble-Foundation-${version}-arm64.${ext}`),
    'mac-x64': ['dmg', 'zip'].map((ext) => `Amble-Foundation-${version}-x64.${ext}`),
    ios: [`Amble-Foundation-${version}-ios-ad-hoc.ipa`],
  };
}

export function stageAssets(input, output, version) {
  const groups = expectedAssets(version);
  assert.deepEqual(readdirSync(input).sort(), Object.keys(groups).sort());
  const selected = [];
  for (const [group, names] of Object.entries(groups)) {
    const dir = join(input, group);
    assert.ok(lstatSync(dir).isDirectory() && !lstatSync(dir).isSymbolicLink());
    assert.deepEqual(readdirSync(dir).sort(), [...names, 'SHA256SUMS.txt'].sort());
    const sumsPath = join(dir, 'SHA256SUMS.txt');
    assert.ok(lstatSync(sumsPath).isFile() && !lstatSync(sumsPath).isSymbolicLink());
    const sums = readFileSync(sumsPath, 'utf8');
    const expectedSums = [];
    for (const name of names) {
      const path = join(dir, name);
      const stat = lstatSync(path);
      assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.size > 64 && stat.size < 2 ** 31);
      const bytes = readFileSync(path);
      if (name.endsWith('.dmg')) assert.equal(bytes.subarray(-512, -508).toString(), 'koly');
      else assert.equal(bytes.subarray(0, 4).toString('hex'), '504b0304');
      const digest = sha256(bytes);
      expectedSums.push(`${digest}  ${name}`);
      selected.push({ path, name, digest });
    }
    assert.deepEqual(
      sums.trim().split('\n').sort(),
      expectedSums.sort(),
      'Artifact hash mismatch.',
    );
  }
  // Only create the upload directory after all incoming assets have passed.
  mkdirSync(output);
  for (const file of selected) {
    copyFileSync(file.path, join(output, file.name));
    assert.equal(sha256(readFileSync(join(output, file.name))), file.digest);
  }
  writeFileSync(
    join(output, 'SHA256SUMS.txt'),
    selected.map((file) => `${file.digest}  ${file.name}`).join('\n') + '\n',
  );
  return [...selected.map((file) => join(output, file.name)), join(output, 'SHA256SUMS.txt')];
}

export function draftArguments(release, files) {
  return [
    'release',
    'create',
    release.tag,
    ...files,
    '--repo',
    releaseRepository,
    '--target',
    'main',
    '--draft',
    '--prerelease',
    '--latest=false',
    '--title',
    `Amble ${release.version} — Apple testing`,
    '--notes',
    'Experimental testing build. macOS DMG/ZIP: Apple Silicon and Intel; unsigned and not notarized. ' +
      'iOS IPA: Ad Hoc, installable only on devices included in its provisioning profile. ' +
      'Install using Xcode or Apple Configurator. This is not an App Store or TestFlight build. ' +
      'Checksums are included. No in-app update feed. Installed upgrade and device acceptance remain required.',
  ];
}

function gh(args) {
  try {
    return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch {
    throw new Error(
      'GitHub release operation failed; inspect authentication or an existing draft before retrying.',
    );
  }
}

function main() {
  // One version identity across the desktop package, the app release file and
  // the lock, so a partial bump cannot package an app that reports a release it
  // is not running.
  const identity = checkFoundationVersions('.');
  assert.ok(
    identity.aligned,
    `Version identity differs: desktop ${identity.desktopVersion}, app ${identity.appVersion}, lock ${identity.lockVersion}.`,
  );
  const release = validateRelease(process.env, identity.desktopVersion, identity.appVersion);
  switch (process.argv[2]) {
    case 'check':
      assertReleaseRepository(process.env);
      assert.equal(git('rev-parse', 'HEAD'), release.commit);
      process.stdout.write(`version=${release.version}\ntag=${release.tag}\n`);
      break;
    case 'capture':
      captureSource(release.commit, join(process.env.EVIDENCE, 'source.json'));
      break;
    case 'verify-source':
      process.stdout.write(
        JSON.stringify(verifySource(release.commit, join(process.env.EVIDENCE, 'source.json'))) +
          '\n',
      );
      break;
    case 'draft': {
      assertPublicReleaseRepository(
        JSON.parse(gh(['repo', 'view', releaseRepository, '--json', 'nameWithOwner,isPrivate'])),
        JSON.parse(gh(['api', `repos/${releaseRepository}/git/trees/main?recursive=1`])),
      );
      const files = stageAssets(
        process.env.APPLE_DOWNLOADS,
        process.env.APPLE_UPLOADS,
        release.version,
      );
      gh(draftArguments(release, files));
      process.stdout.write('Apple testing draft created. Publication remains a separate action.\n');
      break;
    }
    default:
      throw new Error(
        'Use check, capture, verify-source or draft from the Apple release workflow.',
      );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
