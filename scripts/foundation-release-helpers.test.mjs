import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import reviewedPublicTree from './release-public-tree.json' with { type: 'json' };
import {
  parseReleaseArguments,
  stageInstaller,
  assertWindowsProductName,
  assertWindowsUnsignedStatus,
  releaseArguments,
  assertPublicReleaseRepository,
  releaseRepository,
  windowsPowerShellEnvironment,
} from './foundation-release-helpers.mjs';

test('a Windows executable must carry the Amble display name, not a legacy one', () => {
  assert.doesNotThrow(() =>
    assertWindowsProductName({ FileDescription: 'Amble', ProductName: 'Amble' }),
  );
  // The previous names no longer pass the release audit.
  for (const legacy of ['Lyre', 'Lyre Studio']) {
    assert.throws(
      () => assertWindowsProductName({ FileDescription: legacy, ProductName: 'Amble' }),
      /FileDescription must be "Amble"/,
    );
    assert.throws(
      () => assertWindowsProductName({ FileDescription: 'Amble', ProductName: legacy }),
      /ProductName must be "Amble"/,
    );
  }
  assert.throws(() => assertWindowsProductName(undefined), /FileDescription/);
});

test('unsigned audit accepts only the safe Authenticode NotSigned status', () => {
  assert.doesNotThrow(() => assertWindowsUnsignedStatus('NotSigned'));
  assert.throws(() => assertWindowsUnsignedStatus('Valid'), /status was Valid/);
  assert.throws(() => assertWindowsUnsignedStatus('secret path'), /status was Unrecognized/);
});

async function fixture(t) {
  const parent = await realpath(tmpdir());
  const dir = await mkdtemp(join(parent, 'amble-release-test-'));
  t.after(async () => {
    assert.equal(dirname(await realpath(dir)), parent);
    assert.ok(basename(dir).startsWith('amble-release-test-'));
    await rm(dir, { recursive: true, force: true });
  });
  const stage = join(dir, 'stage');
  await mkdir(stage);
  const installer = join(dir, 'Amble-Setup-0.1.1-x64.exe');
  const bytes = Buffer.alloc(128);
  bytes.write('MZ');
  bytes.writeUInt32LE(64, 60);
  bytes.write('PE\0\0', 64);
  await writeFile(installer, bytes);
  return { dir, stage, installer, bytes };
}

test('release defaults to a draft and rejects mismatched versions, arbitrary files and unknown flags', () => {
  assert.equal(parseReleaseArguments([], '0.1.1').publish, false);
  for (const args of [
    ['--version', '0.1.2'],
    ['--version', '../source'],
    ['--installer', 'source.zip'],
    ['--repo', 'wrong/repo'],
    ['--version'],
    ['--publish', '--dry-run'],
  ]) {
    assert.throws(() => parseReleaseArguments(args, '0.1.1'));
  }
  assert.equal(parseReleaseArguments(['--', '--publish'], '0.1.1').publish, true);
});

test('only one stable installer enters public staging; its digest and adjacent secrets stay private', async (t) => {
  const f = await fixture(t);
  await writeFile(join(f.dir, '.env'), 'PRIVATE_FIXTURE=not-for-upload');
  await writeFile(join(f.dir, 'source.zip'), 'private source');
  const checked = [];
  const staged = await stageInstaller({ installer: f.installer }, f.stage, (path) =>
    checked.push(path),
  );
  assert.deepEqual(checked, [join(f.stage, 'Amble-Setup.exe')]);
  assert.deepEqual(
    staged.files.map((file) => basename(file)),
    ['Amble-Setup.exe'],
  );
  assert.deepEqual(await readFile(staged.files[0]), f.bytes);
  assert.match(staged.digest, /^[a-f0-9]{64}$/);
  assert.equal(staged.digest, createHash('sha256').update(f.bytes).digest('hex'));
  assert.deepEqual(await readdir(f.stage), ['Amble-Setup.exe']);
});

test('renamed non-executables and signature failures cannot produce a release set', async (t) => {
  const f = await fixture(t);
  await assert.rejects(
    stageInstaller({ installer: f.installer }, f.stage, () => {
      throw new Error('bad signer');
    }),
    /bad signer/,
  );
  await writeFile(f.installer, Buffer.alloc(128));
  await assert.rejects(
    stageInstaller({ installer: f.installer }, f.stage, () =>
      assert.fail('must not reach signature verifier'),
    ),
    /not a Windows executable/,
  );
});

test('unsigned mode checks unsigned status, keeps the upload allowlist, and labels the release', async (t) => {
  const f = await fixture(t);
  const options = parseReleaseArguments(
    ['--unsigned', '--installer', f.installer, '--publish'],
    '0.1.1',
  );
  const checked = [];
  const staged = await stageInstaller(
    options,
    f.stage,
    () => assert.fail('signed verification is not used in unsigned mode'),
    (file) => checked.push(file),
  );
  assert.deepEqual(checked, [staged.files[0]]);
  assert.equal(staged.files.length, 1);
  const args = releaseArguments(options, staged.files);
  assert.match(args[args.indexOf('--title') + 1], /\(unsigned\)/);
  assert.ok(args.includes('--notes-file'));
  assert.equal(args.includes('--notes'), false);
  await assert.rejects(
    stageInstaller(
      options,
      f.stage,
      () => {},
      () => {
        throw new Error('unexpected signed or invalid file');
      },
    ),
    /unexpected signed or invalid file/,
  );
});

test('destination checks reject private repos, changed owners, source additions and truncated trees', () => {
  const repo = { nameWithOwner: releaseRepository, isPrivate: false };
  const tree = {
    sha: reviewedPublicTree.reviewedPublicCommit,
    truncated: false,
    tree: structuredClone(reviewedPublicTree.tree),
  };
  assert.doesNotThrow(() => assertPublicReleaseRepository(repo, tree));
  assert.throws(() => assertPublicReleaseRepository({ ...repo, isPrivate: true }, tree));
  assert.throws(() =>
    assertPublicReleaseRepository({ ...repo, nameWithOwner: 'AmbleCode/Amble' }, tree),
  );
  assert.throws(() => assertPublicReleaseRepository(repo, { ...tree, truncated: true }));
  assert.throws(() => assertPublicReleaseRepository(repo, { ...tree, sha: 'a'.repeat(40) }));
  for (const delta of [
    { sha: 'b'.repeat(40) },
    { mode: '120000' },
    { mode: '100755' },
    { type: 'commit' },
    { size: 0 },
  ]) {
    const changed = structuredClone(tree);
    Object.assign(
      changed.tree.find((entry) => entry.path === 'README.md'),
      delta,
    );
    assert.throws(() => assertPublicReleaseRepository(repo, changed));
  }
  assert.throws(() =>
    assertPublicReleaseRepository(repo, { ...tree, tree: [...tree.tree.slice(1), tree.tree[1]] }),
  );
  assert.throws(() => assertPublicReleaseRepository(repo, { ...tree, tree: tree.tree.slice(1) }));
  assert.throws(() =>
    assertPublicReleaseRepository(repo, {
      ...tree,
      tree: [...tree.tree, { path: 'src/app.ts', type: 'blob' }],
    }),
  );
});

test('upload uses one stable EXE and reviewed product notes with no source push or overwrite', () => {
  const files = [join(tmpdir(), 'release folder', 'Amble-Setup.exe')];
  const draft = releaseArguments({ version: '0.1.1', publish: false }, files);
  assert.deepEqual(draft.slice(0, 4), ['release', 'create', 'v0.1.1', ...files]);
  assert.ok(draft.includes('--draft'));
  assert.ok(draft.includes(releaseRepository));
  assert.ok(!draft.some((arg) => arg.includes('*') || arg === '--clobber' || arg === 'push'));
  const published = releaseArguments({ version: '0.1.1', publish: true }, files);
  // Owner rule: a published release is a pre-release that is not latest until promoted.
  assert.ok(published.includes('--prerelease'));
  assert.ok(published.includes('--latest=false'));
  assert.ok(!published.includes('--latest'));
  assert.ok(!published.includes('--draft'));
  const promoted = releaseArguments({ version: '0.1.1', publish: true, latest: true }, files);
  assert.ok(promoted.includes('--latest'));
  assert.ok(!promoted.includes('--prerelease'));
  assert.equal(published.includes('--notes'), false);
  assert.ok(
    published[published.indexOf('--notes-file') + 1].endsWith(
      join('docs', 'releases', 'notes', '0.1.1.md'),
    ),
  );
  for (const invalid of [
    [...files, join(tmpdir(), 'Amble-Setup.exe')],
    [join(tmpdir(), 'Amble-Setup-0.1.1-x64.exe')],
    [files[0], join(tmpdir(), 'private-source.zip')],
    [files[0], join(tmpdir(), 'SHA256SUMS.txt')],
    [files[0], files[0]],
  ])
    assert.throws(
      () => releaseArguments({ version: '0.1.1', publish: true }, invalid),
      /only the stable/,
    );
});

test('staging rejects unversioned, private and mismatched Windows installer names before verification', async (t) => {
  const f = await fixture(t);
  for (const name of [
    'Amble-Setup.exe',
    'Amble-Setup-0.1.8-test-x64.exe',
    'source.exe',
    'Amble-Setup-0.1.8-x64.exe\n',
    // The producer name before the Amble rename is no longer a releasable installer.
    'Amble-Foundation-Setup-0.1.8-x64.exe',
  ]) {
    const installer = join(f.dir, name);
    await assert.rejects(
      stageInstaller({ installer }, f.stage, () => assert.fail('must not verify')),
      /versioned Windows/,
    );
  }
  await assert.rejects(
    stageInstaller({ installer: f.installer, version: '0.1.8' }, f.stage, () =>
      assert.fail('must not verify'),
    ),
    /matching the release/,
  );
});

// The legacy `.github/workflows/desktop-release.yml` upload-selection test was
// retired with that workflow (legacy-retirement Phase 4). `foundation-release-helpers.mjs`
// and its helper exports remain because the foundation packaging scripts consume
// `verifyWindowsUnsigned` / `assertPublicReleaseRepository`; the foundation release
// workflow has its own coverage in `scripts/foundation-non-apple-release.test.mjs`.

test('Windows PowerShell does not inherit the caller module path', () => {
  assert.deepEqual(
    windowsPowerShellEnvironment({ PSModulePath: 'a', psmodulepath: 'b', SystemRoot: 'c' }),
    { SystemRoot: 'c' },
  );
});
