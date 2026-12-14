import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  assertReleasedHere,
  APP_CATALOG,
  bump,
  check,
  compareVersions,
  INVENTORY,
  feedProblems,
  isPermissive,
  nextCatalogue,
  nextFeed,
  parseSourceRef,
  SERVER_CATALOG,
} from './plugin-release.mjs';

test('orders versions by semantic precedence, prereleases before their release', () => {
  const ordered = ['0.1.0-preview.1', '0.1.0-preview.2', '0.1.0-preview.10', '0.1.0', '0.1.1', '0.2.0', '1.0.0'];
  for (let i = 0; i < ordered.length - 1; i += 1) {
    assert.equal(compareVersions(ordered[i], ordered[i + 1]), -1, `${ordered[i]} < ${ordered[i + 1]}`);
    assert.equal(compareVersions(ordered[i + 1], ordered[i]), 1);
  }
  assert.equal(compareVersions('0.1.0-alpha', '0.1.0-alpha.1'), -1);
  assert.equal(compareVersions('0.1.0-1', '0.1.0-alpha'), -1);
  assert.equal(compareVersions('2.0.0', '2.0.0'), 0);
  assert.throws(() => compareVersions('2.0', '2.0.0'));
});

test('lists only MIT and Apache-2.0', () => {
  for (const ok of ['MIT', 'Apache-2.0', 'MIT OR Apache-2.0']) assert.equal(isPermissive(ok), true);
  for (const no of ['', undefined, 'LicenseRef-Amble-EULA', 'GPL-3.0', '(MIT)', 'MIT AND GPL-3.0'])
    assert.equal(isPermissive(no), false);
});

test('reads the source tag', () => {
  assert.deepEqual(parseSourceRef('refs/tags/plugins/github-panel-v0.1.0-preview.2'), {
    id: 'github-panel',
    version: '0.1.0-preview.2',
  });
  for (const ref of ['refs/tags/github-panel-v0.1.0', 'refs/heads/plugins/x-v1.0.0', 'refs/tags/plugins/X-v1.0.0', 'refs/tags/plugins/x-v1.0'])
    assert.throws(() => parseSourceRef(ref));
});

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'plugin-release-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (file, value) => {
    mkdirSync(join(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`);
  };
  const dir = 'app/extensions/demo';
  put(`${dir}/package.json`, { name: '@amble/demo', version: '0.1.0', license: 'MIT' });
  put(`${dir}/LICENSE`, 'MIT');
  put(`${dir}/index.client.tsx`, 'export {};');
  put(`${dir}/old.ts`, 'export {};');
  put(INVENTORY, {
    products: [
      {
        id: 'demo',
        directory: dir,
        version: '0.1.0',
        requiredNotices: ['LICENSE'],
        members: ['LICENSE', 'index.client.tsx', 'old.ts', 'package.json'],
        blockers: [],
        expectedLicense: 'MIT',
      },
    ],
  });
  const entry = {
    id: 'demo',
    category: 'plugin',
    name: 'Demo',
    version: '0.1.0',
    releaseTag: 'demo-v0.1.0',
    license: 'MIT',
    summary: 'A demo.',
    reason: 'Published.',
    requirements: ['Amble'],
    setup: ['Install it.'],
  };
  put(APP_CATALOG, [entry]);
  put(SERVER_CATALOG, [entry]);
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['add', '-A'], { cwd: root });
  return { root, dir, put };
}

test('bump sets every pin and shows file list changes for review', (t) => {
  const { root, dir, put } = fixture(t);
  rmSync(join(root, dir, 'old.ts'));
  put(`${dir}/server/new.ts`, 'export {};');
  put(`${dir}/server/new.test.ts`, 'export {};');
  put(`${dir}/THIRD_PARTY_NOTICES.md`, 'notices');
  execFileSync('git', ['add', '-A'], { cwd: root });
  assert.throws(() => bump(root, 'demo', '0.1.0'), /newer/);
  assert.throws(() => bump(root, 'demo', '0.0.9'), /newer/);
  const changes = bump(root, 'demo', '0.2.0-preview.1');
  assert.deepEqual(changes, { added: ['THIRD_PARTY_NOTICES.md', 'server/new.ts'], removed: ['old.ts'] });
  const product = JSON.parse(readFileSync(join(root, INVENTORY), 'utf8')).products[0];
  assert.deepEqual(product.members, ['LICENSE', 'THIRD_PARTY_NOTICES.md', 'index.client.tsx', 'package.json', 'server/new.ts']);
  assert.deepEqual(product.requiredNotices, ['LICENSE', 'THIRD_PARTY_NOTICES.md']);
  assert.equal(check(root, 'demo', '0.2.0-preview.1').app.releaseTag, 'demo-v0.2.0-preview.1');
});

test('check refuses drifted pins, held entries, blockers and non-permissive licences', (t) => {
  const { root, put } = fixture(t);
  assert.doesNotThrow(() => check(root, 'demo', '0.1.0'));
  assert.throws(() => check(root, 'demo', '0.1.1'), /not 0\.1\.1/);
  const server = JSON.parse(readFileSync(join(root, SERVER_CATALOG), 'utf8'));
  put(SERVER_CATALOG, [{ ...server[0], status: 'held' }]);
  assert.throws(() => check(root, 'demo', '0.1.0'), /held/);
  put(SERVER_CATALOG, [{ ...server[0], license: 'LicenseRef-Amble-EULA' }]);
  assert.throws(() => check(root, 'demo', '0.1.0'), /only MIT or Apache-2\.0/);
  put(SERVER_CATALOG, [{ ...server[0], releaseTag: 'demo-v0.0.9' }]);
  assert.throws(() => check(root, 'demo', '0.1.0'), /release tag/);
  assert.throws(() => check(root, 'missing', '0.1.0'), /not a reviewed product/);
});

test('the feed gains a newer entry with an official artifact and a higher revision', () => {
  const reviewed = { id: 'demo', category: 'plugin', name: 'Demo', license: 'MIT', summary: 's', reason: 'r', requirements: ['a'], setup: ['b'] };
  const official = 'https://github.com/AmbleCode/amble-releases/releases/download/other-v1.0.0/';
  const other = { id: 'other', category: 'plugin', version: '1.0.0', requirements: ['a'], setup: ['b'], artifact: { url: `${official}other-1.0.0.zip`, checksums: `${official}SHA256SUMS-other.txt`, sha256: 'b'.repeat(64), size: 5 } };
  const sha256 = 'a'.repeat(64);
  const first = nextFeed({ schemaVersion: 1, revision: 5, addons: [other] }, reviewed, { version: '0.1.0', sha256, size: 10 });
  assert.equal(first.revision, 6);
  assert.deepEqual(first.addons.map((entry) => entry.id), ['other', 'demo']);
  assert.deepEqual(first.addons[1].artifact, {
    url: 'https://github.com/AmbleCode/amble-releases/releases/download/demo-v0.1.0/demo-0.1.0.zip',
    checksums: 'https://github.com/AmbleCode/amble-releases/releases/download/demo-v0.1.0/SHA256SUMS-demo.txt',
    sha256,
    size: 10,
  });
  const second = nextFeed(first, reviewed, { version: '0.1.1', sha256, size: 10 });
  assert.equal(second.revision, 7);
  assert.equal(second.addons.filter((entry) => entry.id === 'demo').length, 1);
  assert.throws(() => nextFeed(second, reviewed, { version: '0.1.1', sha256, size: 10 }), /already offers/);
  assert.throws(() => nextFeed(second, reviewed, { version: '0.1.0', sha256, size: 10 }), /already offers/);
  assert.throws(() => nextFeed(second, reviewed, { version: '0.2.0', sha256: 'bad', size: 10 }));
  assert.throws(() => nextFeed(second, reviewed, { version: '0.2.0', sha256, size: 0 }));
});

test('the plugin list takes the reviewed entry', () => {
  const list = [{ id: 'a', version: '1' }, { id: 'demo', version: '0.1.0' }];
  assert.deepEqual(nextCatalogue(list, { id: 'demo', version: '0.2.0' }), [{ id: 'a', version: '1' }, { id: 'demo', version: '0.2.0' }]);
  assert.deepEqual(nextCatalogue(list, { id: 'new', version: '1' }).map((entry) => entry.id), ['a', 'demo', 'new']);
});

test('refuses to publish a feed the app would reject as a whole', () => {
  const reviewed = { id: 'demo', category: 'plugin', name: 'Demo', license: 'MIT', summary: 's', reason: 'r', requirements: ['a'], setup: ['b'] };
  const stale = {
    id: 'old', category: 'addon', version: '0.1.0', requirements: ['a'], setup: ['b'],
    artifact: { url: 'https://github.com/LyreStudio/lyre-releases/releases/download/old-v0.1.0/old-0.1.0.zip', checksums: 'https://github.com/LyreStudio/lyre-releases/releases/download/old-v0.1.0/SHA256SUMS-old.txt', sha256: 'c'.repeat(64), size: 5 },
  };
  assert.deepEqual(feedProblems({ schemaVersion: 1, revision: 1, addons: [stale] }), [
    'entry old: artifact url is not on AmbleCode/amble-releases',
    'entry old: artifact checksums is not on AmbleCode/amble-releases',
  ]);
  assert.throws(
    () => nextFeed({ schemaVersion: 1, revision: 5, addons: [stale] }, reviewed, { version: '0.1.0', sha256: 'a'.repeat(64), size: 10 }),
    /rejected by the app[\s\S]*entry old/,
  );
});

test('a standalone add-on repository mirrors the add-on and keeps its own files', async (t) => {
  const { syncStandalone } = await import('./plugin-release.mjs');
  const root = mkdtempSync(join(tmpdir(), 'plugin-standalone-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (file, text) => {
    mkdirSync(join(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  put('source/app/extensions/demo/index.ts', 'new');
  put('source/app/extensions/demo/client/new.tsx', 'added');
  put('target/index.ts', 'old');
  put('target/client/gone.tsx', 'deleted upstream');
  put('target/NOTICE', 'standalone notice');
  put('target/.github/dependabot.yml', 'kept');
  const result = syncStandalone({
    sourceRoot: join(root, 'source'),
    directory: 'app/extensions/demo',
    targetRoot: join(root, 'target'),
    keep: ['NOTICE', '.github/**'],
    sourceFiles: ['index.ts', 'client/new.tsx'],
    targetFiles: ['index.ts', 'client/gone.tsx', 'NOTICE', '.github/dependabot.yml'],
  });
  assert.deepEqual(result, { copied: ['client/new.tsx', 'index.ts'], removed: ['client/gone.tsx'] });
  assert.equal(readFileSync(join(root, 'target/index.ts'), 'utf8'), 'new');
  assert.equal(readFileSync(join(root, 'target/client/new.tsx'), 'utf8'), 'added');
  assert.equal(readFileSync(join(root, 'target/NOTICE'), 'utf8'), 'standalone notice');
  assert.equal(readFileSync(join(root, 'target/.github/dependabot.yml'), 'utf8'), 'kept');
  assert.throws(() => readFileSync(join(root, 'target/client/gone.tsx')));
});

test('bump edits catalogue values in place and keeps the formatting', async () => {
  const { setEntryField } = await import('./plugin-release.mjs');
  const text = '[\n  {\n    "id": "a",\n    "version": "1.0.0",\n    "credits": ["x"]\n  },\n  {\n    "id": "demo",\n    "version": "0.1.0",\n    "credits": ["Built by Amble."],\n    "releaseTag": "demo-v0.1.0"\n  }\n]\n';
  const next = setEntryField(setEntryField(text, 'demo', 'version', '0.2.0'), 'demo', 'releaseTag', 'demo-v0.2.0');
  assert.equal(next, text.replace('"version": "0.1.0"', '"version": "0.2.0"').replace('demo-v0.1.0', 'demo-v0.2.0'));
  assert.equal(JSON.parse(next)[0].version, '1.0.0');
  assert.throws(() => setEntryField(text, 'missing', 'version', '1.0.0'), /one missing entry/);
  assert.throws(() => setEntryField(text, 'a', 'releaseTag', 'a-v1'), /no single releaseTag/);
});

test('catalogue edits find fields before the id and ignore nested ones', async () => {
  const { setEntryField } = await import('./plugin-release.mjs');
  const text = '[\n  {\n    "license": "MIT",\n    "id": "org",\n    "demo": { "license": "nested" },\n    "credits": ["a \\"quoted\\" { brace"]\n  },\n  { "id": "x", "license": "MIT" }\n]\n';
  const next = setEntryField(text, 'org', 'license', 'Apache-2.0');
  const parsed = JSON.parse(next);
  assert.equal(parsed[0].license, 'Apache-2.0');
  assert.equal(parsed[0].demo.license, 'nested');
  assert.equal(parsed[1].license, 'MIT');
  assert.equal(next, text.replace('"license": "MIT",\n    "id": "org"', '"license": "Apache-2.0",\n    "id": "org"'));
});

test('add-ons with their own release are refused here', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  for (const id of ['amble-design', 'video-editor'])
    assert.throws(() => assertReleasedHere(root, id), /released from/);
  assert.doesNotThrow(() => assertReleasedHere(root, 'github-panel'));
});
