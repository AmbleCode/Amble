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
  assertWindowsSignatureStatus,
  assertWindowsUnsignedStatus,
  releaseArguments,
  assertPublicReleaseRepository,
  releaseRepository,
  windowsPowerShellEnvironment,
} from './foundation-release-helpers.mjs';
import windowsSigning from '../app/packages/desktop/scripts/windows-signing.cjs';
import { selectDesktopArtifacts } from './resolve-desktop-release-artifacts.mjs';

const { resolveWindowsSigning, electronBuilderSigning } = windowsSigning;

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

test('a signed audit requires a valid signature from the exact expected subject', () => {
  const subject = 'CN=AmbleCode LLC, O=AmbleCode LLC, C=US';
  assert.doesNotThrow(() => assertWindowsSignatureStatus('Valid', subject, subject));
  assert.throws(
    () => assertWindowsSignatureStatus('NotSigned', undefined, subject),
    /status was NotSigned/,
  );
  assert.throws(
    () =>
      assertWindowsSignatureStatus(
        'Valid',
        'CN=Somebody Else, O=Somebody Else, C=US',
        subject,
      ),
    /differs from the expected certificate subject/,
  );
  assert.throws(
    () => assertWindowsSignatureStatus('Valid', subject, 'CN=AmbleCode LLC'),
    /differs from the expected certificate subject/,
  );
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
    assertPublicReleaseRepository({ ...repo, nameWithOwner: 'AmbleCode/amble-releases' }, tree),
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

// Windows signing is opt-in. These cases pin the boundary between an unsigned
// release (the default) and a release that must be signed.

const SIGN_PUBLISHER = 'AmbleCode LLC';
const SIGN_SUBJECT = 'CN=AmbleCode LLC, O=AmbleCode LLC, C=US';

function pfxEnvironment() {
  return {
    WIN_CSC_LINK: 'base64-pfx',
    WIN_CSC_KEY_PASSWORD: 'password',
    AMBLE_WINDOWS_PUBLISHER: SIGN_PUBLISHER,
    AMBLE_WINDOWS_SIGNER_SUBJECT: SIGN_SUBJECT,
  };
}

function azureEnvironment() {
  return {
    AMBLE_AZURE_SIGNING_ENDPOINT: 'https://eus.codesigning.azure.net',
    AMBLE_AZURE_SIGNING_ACCOUNT: 'amblecode',
    AMBLE_AZURE_SIGNING_PROFILE: 'amble-release',
    AMBLE_AZURE_TENANT_ID: 'tenant',
    AMBLE_AZURE_CLIENT_ID: 'client',
    AMBLE_AZURE_CLIENT_SECRET: 'secret',
    AMBLE_WINDOWS_PUBLISHER: SIGN_PUBLISHER,
    AMBLE_WINDOWS_SIGNER_SUBJECT: SIGN_SUBJECT,
  };
}

test('no signing variables keeps the unsigned Windows build', () => {
  assert.deepEqual(resolveWindowsSigning({}), { mode: 'none', native: false });
  assert.deepEqual(electronBuilderSigning({}), {});
  assert.deepEqual(resolveWindowsSigning({ AMBLE_WINDOWS_PUBLISHER: SIGN_PUBLISHER }), {
    mode: 'none',
    native: false,
  });
});

test('a PFX build signs with the published identity only', () => {
  const plan = resolveWindowsSigning(pfxEnvironment());
  assert.equal(plan.mode, 'pfx');
  assert.equal(plan.native, true);
  assert.equal(plan.subject, SIGN_SUBJECT);
  assert.deepEqual(electronBuilderSigning(pfxEnvironment()), {
    signtoolOptions: { publisherName: SIGN_PUBLISHER },
  });
});

test('a partial PFX configuration fails instead of shipping unsigned', () => {
  const env = pfxEnvironment();
  delete env.WIN_CSC_KEY_PASSWORD;
  assert.throws(() => resolveWindowsSigning(env), /incomplete; set WIN_CSC_KEY_PASSWORD/);
});

test('Azure Artifact Signing maps onto electron-builder azureSignOptions', () => {
  const plan = resolveWindowsSigning(azureEnvironment());
  assert.equal(plan.mode, 'azure');
  assert.equal(plan.native, true);
  assert.deepEqual(electronBuilderSigning(azureEnvironment()), {
    azureSignOptions: {
      endpoint: 'https://eus.codesigning.azure.net',
      codeSigningAccountName: 'amblecode',
      certificateProfileName: 'amble-release',
      publisherName: SIGN_PUBLISHER,
      fileDigest: 'SHA256',
      timestampDigest: 'SHA256',
      timestampRfc3161: 'http://timestamp.acs.microsoft.com',
    },
  });
  const incomplete = azureEnvironment();
  const { AMBLE_AZURE_CLIENT_SECRET: _secret, ...withoutSecret } = incomplete;
  assert.throws(() => resolveWindowsSigning(withoutSecret), /AMBLE_AZURE_CLIENT_SECRET/);
  assert.equal(resolveWindowsSigning({ ...withoutSecret, AMBLE_AZURE_AUTH: 'oidc' }).oidc, true);
  assert.throws(
    () => resolveWindowsSigning({ ...incomplete, AMBLE_AZURE_AUTH: 'oidc' }),
    /does not use AMBLE_AZURE_CLIENT_SECRET/,
  );
  assert.throws(
    () => resolveWindowsSigning({ ...withoutSecret, AMBLE_AZURE_AUTH: 'other' }),
    /must be "oidc"/,
  );
  delete incomplete.AMBLE_AZURE_SIGNING_PROFILE;
  assert.throws(() => resolveWindowsSigning(incomplete), /AMBLE_AZURE_SIGNING_PROFILE/);
});

test('a certificate in the runner store is selected by SHA-1 or subject name', () => {
  const bySha1 = {
    ...pfxEnvironment(),
    WIN_CSC_LINK: undefined,
    WIN_CSC_KEY_PASSWORD: undefined,
    AMBLE_WINDOWS_CERT_SHA1: 'a'.repeat(40),
  };
  assert.equal(resolveWindowsSigning(bySha1).mode, 'store');
  assert.deepEqual(electronBuilderSigning(bySha1), {
    signtoolOptions: { certificateSha1: 'a'.repeat(40), publisherName: SIGN_PUBLISHER },
  });
  const bySubject = {
    ...bySha1,
    AMBLE_WINDOWS_CERT_SHA1: undefined,
    AMBLE_WINDOWS_CERT_SUBJECT_NAME: SIGN_PUBLISHER,
  };
  assert.equal(resolveWindowsSigning(bySubject).mode, 'store');
  assert.deepEqual(electronBuilderSigning(bySubject), {
    signtoolOptions: { certificateSubjectName: SIGN_PUBLISHER, publisherName: SIGN_PUBLISHER },
  });
  assert.throws(
    () =>
      resolveWindowsSigning({
        AMBLE_WINDOWS_CERT_SHA1: 'a'.repeat(40),
        AMBLE_WINDOWS_CERT_SUBJECT_NAME: SIGN_PUBLISHER,
        AMBLE_WINDOWS_PUBLISHER: SIGN_PUBLISHER,
        AMBLE_WINDOWS_SIGNER_SUBJECT: SIGN_SUBJECT,
      }),
    /exactly one of/,
  );
});

test('two signing modes, a missing identity or a non-DN subject are refused', () => {
  assert.throws(
    () => resolveWindowsSigning({ ...pfxEnvironment(), ...azureEnvironment() }),
    /exactly one Windows signing mode; found azure, pfx/,
  );
  const noPublisher = pfxEnvironment();
  delete noPublisher.AMBLE_WINDOWS_PUBLISHER;
  assert.throws(() => resolveWindowsSigning(noPublisher), /AMBLE_WINDOWS_PUBLISHER/);
  const shortSubject = pfxEnvironment();
  shortSubject.AMBLE_WINDOWS_SIGNER_SUBJECT = SIGN_PUBLISHER;
  assert.throws(() => resolveWindowsSigning(shortSubject), /starting with CN=/);
});

test('SignPath is refused because it cannot sign the app before it is embedded', () => {
  assert.throws(
    () =>
      resolveWindowsSigning({
        SIGNPATH_API_TOKEN: 'token',
        SIGNPATH_ORGANIZATION_ID: 'organization',
        AMBLE_WINDOWS_PUBLISHER: SIGN_PUBLISHER,
        AMBLE_WINDOWS_SIGNER_SUBJECT: SIGN_SUBJECT,
      }),
    /SignPath signs a finished artifact/,
  );
});

// Release artifact selection: the newest attempt wins, and a signed Windows
// artifact is preferred over an unsigned one from the same attempt.

const RELEASE_COMMIT = 'a'.repeat(40);
const RELEASE_RUN = 42;

function releaseArtifact(name, { id = 1, expired = false } = {}) {
  return { name, id, expired, workflow_run: { id: RELEASE_RUN, head_sha: RELEASE_COMMIT } };
}

function selectReleaseArtifacts(artifacts, attempt = 1) {
  return selectDesktopArtifacts(
    [
      ...artifacts,
      releaseArtifact(`signed-macos-arm64-${RELEASE_COMMIT}-${attempt}`, { id: 97 }),
      releaseArtifact(`signed-macos-x64-${RELEASE_COMMIT}-${attempt}`, { id: 98 }),
      releaseArtifact(`release-linux-x64-${RELEASE_COMMIT}-${attempt}`, { id: 99 }),
    ],
    { commit: RELEASE_COMMIT, runId: RELEASE_RUN, attempt },
  );
}

test('an unsigned Windows producer keeps the release working', () => {
  const result = selectReleaseArtifacts([
    releaseArtifact(`experimental-windows-x64-${RELEASE_COMMIT}-1`, { id: 10 }),
  ]);
  assert.equal(result.selected.windows, 10);
  assert.equal(result.windowsSigned, false);
});

test('a signed Windows producer is selected and reported', () => {
  const result = selectReleaseArtifacts([
    releaseArtifact(`signed-windows-x64-${RELEASE_COMMIT}-1`, { id: 20 }),
  ]);
  assert.equal(result.selected.windows, 20);
  assert.equal(result.windowsSigned, true);
});

test('the newest attempt wins even when only the older attempt was signed', () => {
  const result = selectReleaseArtifacts(
    [
      releaseArtifact(`signed-windows-x64-${RELEASE_COMMIT}-1`, { id: 30 }),
      releaseArtifact(`experimental-windows-x64-${RELEASE_COMMIT}-2`, { id: 31 }),
    ],
    2,
  );
  assert.equal(result.selected.windows, 31);
  assert.equal(result.windowsSigned, false);
});

test('two Windows producers at one attempt, a missing or an expired artifact are refused', () => {
  assert.throws(
    () =>
      selectReleaseArtifacts([
        releaseArtifact(`signed-windows-x64-${RELEASE_COMMIT}-1`, { id: 40 }),
        releaseArtifact(`experimental-windows-x64-${RELEASE_COMMIT}-1`, { id: 41 }),
      ]),
    /Ambiguous windows artifact attempt/,
  );
  assert.throws(() => selectReleaseArtifacts([]), /Missing same-run windows artifact/);
  assert.throws(
    () =>
      selectReleaseArtifacts([
        releaseArtifact(`experimental-windows-x64-${RELEASE_COMMIT}-1`, { expired: true }),
      ]),
    /has expired/,
  );
});
