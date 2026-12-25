import assert from 'node:assert/strict';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  lstatSync,
  rmSync,
  symlinkSync,
  realpathSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { auditMacosPayload, inventoryMacosPayload } from './audit-foundation-macos-payload.mjs';

function fixture(t) {
  const parent = realpathSync(tmpdir());
  const root = mkdtempSync(join(parent, 'amble-mac-audit-test-'));
  t.after(() => {
    assert.equal(dirname(realpathSync(root)), parent);
    rmSync(root, { recursive: true });
  });
  const app = join(root, 'Amble Studio.app');
  const framework = join(app, 'Contents/Frameworks/Electron Framework.framework');
  mkdirSync(join(framework, 'Versions/A/Resources'), { recursive: true });
  writeFileSync(join(framework, 'Versions/A/Electron Framework'), 'native fixture');
  writeFileSync(join(framework, 'Versions/A/Resources/main.js'), 'const product = "Amble";');
  return { root, app, framework };
}

test('audits every regular file unchanged and preserves original hardlink counts', (t) => {
  const f = fixture(t);
  const original = join(f.framework, 'Versions/A/Resources/main.js');
  const links = lstatSync(original).nlink;
  const result = auditMacosPayload(f.app);
  assert.equal(result.passed, true);
  assert.equal(result.files, 2);
  assert.equal(result.materialization.hardlinks + result.materialization.copies, 2);
  assert.equal(lstatSync(original).nlink, links);
  assert.equal(readFileSync(original, 'utf8'), 'const product = "Amble";');
  writeFileSync(join(f.framework, 'Versions/A/Resources/leak.map'), 'source map');
  assert.equal(auditMacosPayload(f.app).passed, false);
});

test('accepts only reviewed framework indirections and audits targets once', (t) => {
  const f = fixture(t);
  symlinkSync('A', join(f.framework, 'Versions/Current'), 'dir');
  symlinkSync('Versions/Current/Resources', join(f.framework, 'Resources'), 'dir');
  symlinkSync(
    'Versions/Current/Electron Framework',
    join(f.framework, 'Electron Framework'),
    'file',
  );
  const result = auditMacosPayload(f.app);
  assert.equal(result.passed, true);
  assert.equal(result.frameworkLinks.length, 3);
  assert.equal(result.files, 2);
});

test('the audit mirror never shares the original resource inode', (t) => {
  const f = fixture(t);
  const resource = 'Contents/Frameworks/Electron Framework.framework/Versions/A/Resources/main.js';
  const source = lstatSync(join(f.app, resource));
  const result = auditMacosPayload(f.app, {
    audit(mirror) {
      const copied = lstatSync(join(mirror, resource));
      assert.equal(lstatSync(join(f.app, resource)).nlink, source.nlink);
      assert.ok(copied.ino !== source.ino || copied.dev !== source.dev);
      assert.deepEqual(readFileSync(join(mirror, resource)), readFileSync(join(f.app, resource)));
      return { passed: true };
    },
  });
  assert.deepEqual(result.materialization, { hardlinks: 0, copies: 2 });
});

for (const [name, target] of [
  ['escape', '../../../../../outside'],
  ['absolute', '/tmp/outside'],
  ['cycle', 'Current'],
  ['dangling', 'A'],
]) {
  test(`rejects ${name} links without rewriting the app`, (t) => {
    const f = fixture(t);
    if (name === 'dangling') rmSync(join(f.framework, 'Versions/A'), { recursive: true });
    symlinkSync(target, join(f.framework, 'Versions/Current'), 'dir');
    assert.throws(() => inventoryMacosPayload(f.app), /link/);
  });
}

test('rejects unreviewed links outside framework version indirections', (t) => {
  const f = fixture(t);
  symlinkSync('Frameworks', join(f.app, 'Contents/Resources'), 'dir');
  assert.throws(() => auditMacosPayload(f.app), /Unreviewed/);
});

test('rejects npm bin shaped links outside the exact bundled runtime', (t) => {
  const f = fixture(t);
  const modules = join(f.app, 'Contents/Resources/other/node_modules');
  mkdirSync(join(modules, '.bin'), { recursive: true });
  mkdirSync(join(modules, 'tsx'), { recursive: true });
  writeFileSync(join(modules, 'tsx/cli'), 'not an approved link location');
  symlinkSync('../tsx/cli', join(modules, '.bin/tsx'), 'file');
  assert.throws(() => inventoryMacosPayload(f.app), /Unreviewed/);
});

test('the macOS audit hands the application architecture to the payload audit', (t) => {
  const parent = realpathSync(tmpdir());
  const app = mkdtempSync(join(parent, 'amble-macos-architecture-'));
  t.after(() => rmSync(app, { recursive: true, force: true }));
  writeFileSync(join(app, 'file.txt'), 'fixture');
  for (const architecture of ['arm64', 'x64', undefined]) {
    let received;
    auditMacosPayload(app, {
      architecture,
      audit: (_root, options) => {
        received = options;
        return { passed: true, findings: [] };
      },
    });
    assert.deepEqual(received, { architecture });
  }
});
