import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { auditReleasePayload } from './audit-release-payload.mjs';
import sourceMapPolicy from './lib/source-map-policy/index.cjs';
const asar = createRequire(import.meta.url)('@electron/asar');

test('admits only exact physical built-in compiler declarations and retains other findings', async (t) => {
  const parent = realpathSync(tmpdir());
  const temp = mkdtempSync(join(parent, 'amble-plugin-declarations-'));
  t.after(() => {
    asar.uncacheAll();
    assert.equal(dirname(realpathSync(temp)), parent);
    rmSync(temp, { recursive: true, force: true });
  });
  const payload = join(temp, 'payload');
  const put = (name, bytes) => {
    const full = join(payload, name);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, bytes);
  };
  const paths = [
    'claude-code-mods/server/integrations/claude/cross-spawn.d.ts',
    'muse-provider/server/msp.d.ts',
  ];
  for (const relative of paths) {
    const bytes = readFileSync(new URL('../app/plugins/' + relative, import.meta.url));
    for (const prefix of ['resources/', 'Contents/Resources/']) {
      const name = prefix + 'builtin-plugins/' + relative;
      put(name, bytes);
      assert.equal(auditReleasePayload(payload).passed, true);
      put(name, Buffer.concat([bytes, Buffer.from('\n')]));
      assert.ok(
        auditReleasePayload(payload).findings.some(
          (x) => x.path === name && x.category === 'original application TypeScript',
        ),
      );
      put(name, bytes);
    }
  }
  const bytes = readFileSync(new URL('../app/plugins/' + paths[0], import.meta.url));
  put('other/builtin-plugins/' + paths[0], bytes);
  put('resources/builtin-plugins/unknown.d.ts', bytes);
  const input = join(temp, 'archive-input');
  mkdirSync(join(input, 'builtin-plugins', dirname(paths[0])), { recursive: true });
  writeFileSync(join(input, 'builtin-plugins', paths[0]), bytes);
  await asar.createPackage(input, join(payload, 'resources/app.asar'));
  const expected = [
    'other/builtin-plugins/' + paths[0],
    'resources/builtin-plugins/unknown.d.ts',
    'resources/app.asar/builtin-plugins/' + paths[0],
  ];
  for (const name of expected)
    assert.ok(
      auditReleasePayload(payload).findings.some(
        (x) => x.path === name && x.category === 'original application TypeScript',
      ),
    );
  const leaked = 'resources/builtin-plugins/' + paths[0];
  const secret = 'ghp_' + 'x'.repeat(36);
  put(
    leaked,
    Buffer.concat([
      bytes,
      Buffer.from('\n// ' + secret + '\n//# sourceMappingURL=data:application/json;base64,e30='),
    ]),
  );
  const findings = auditReleasePayload(payload).findings.filter((x) => x.path === leaked);
  for (const category of [
    'original application TypeScript',
    'possible GitHub token',
    'inline source map',
  ])
    assert.ok(findings.some((x) => x.category === category));
  assert.ok(!JSON.stringify(findings).includes(secret));
});

test('audits ASAR and extra resources without leaking matched secrets', async (t) => {
  const parent = realpathSync(tmpdir());
  const temp = mkdtempSync(join(parent, 'amble-exposure-'));
  t.after(() => {
    asar.uncacheAll();
    assert.equal(dirname(realpathSync(temp)), parent);
    rmSync(temp, { recursive: true, force: true });
  });
  const input = join(temp, 'input');
  const payload = join(temp, 'payload');
  mkdirSync(input);
  mkdirSync(payload);
  mkdirSync(join(input, 'dist'));
  writeFileSync(join(input, 'dist', 'nested.js'), 'console.log("nested runtime");');
  writeFileSync(join(input, 'main.js'), 'console.log("runtime");');
  await asar.createPackage(input, join(payload, 'app.asar'));
  writeFileSync(join(payload, 'LICENSE.txt'), 'Required third-party notice');
  assert.equal(auditReleasePayload(payload).passed, true);
  assert.equal(auditReleasePayload(payload).textFiles, 3);
  const secret = 'ghp_' + 'x'.repeat(36);
  writeFileSync(
    join(payload, 'renderer.js'),
    `const token="${secret}";\n//# sourceMappingURL=data:application/json;base64,e30=`,
  );
  writeFileSync(join(payload, 'original.ts'), 'export const value = 1;');
  writeFileSync(join(input, 'main.js.map'), '{}');
  await asar.createPackage(input, join(payload, 'app.asar'));
  asar.uncacheAll();
  const result = auditReleasePayload(payload);
  assert.equal(result.passed, false);
  assert.ok(result.findings.some((x) => x.path === 'app.asar/main.js.map'));
  assert.ok(result.findings.some((x) => x.category === 'inline source map'));
  assert.ok(result.findings.some((x) => x.category === 'original application TypeScript'));
  assert.ok(result.findings.some((x) => x.category === 'possible GitHub token'));
  assert.ok(!JSON.stringify(result).includes(secret));
  writeFileSync(join(payload, 'broken.asar'), 'invalid');
  assert.ok(auditReleasePayload(payload).findings.some((x) => x.category === 'unreadable archive'));
});

test('scopes the vendored fastlane allowance to its subtree and keeps secret scanning', (t) => {
  const parent = realpathSync(tmpdir());
  const payload = mkdtempSync(join(parent, 'amble-fastlane-'));
  t.after(() => {
    assert.equal(dirname(realpathSync(payload)), parent);
    rmSync(payload, { recursive: true, force: true });
  });
  const put = (name, content) => {
    const path = join(payload, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  };
  const prefix = 'Contents/Resources/fastlane/';
  put(
    prefix + 'ruby/lib/cert.pem',
    '-----BEGIN CERTIFICATE-----\nfixture\n-----END CERTIFICATE-----\n',
  );
  put(prefix + 'ruby/docs/README.md', '# vendored Ruby documentation\n');
  put(prefix + 'ruby/lib/extension.ts', 'export const value = 1;\n');
  put(prefix + 'gems/README.md', '# vendored gem documentation\n');
  const allowed = auditReleasePayload(payload);
  assert.equal(allowed.passed, true, JSON.stringify(allowed.findings));
  const secret = 'ghp_' + 'x'.repeat(36);
  put(prefix + 'gems/leaked.txt', `token=${secret}\n`);
  const leaked = auditReleasePayload(payload);
  assert.equal(leaked.passed, false);
  assert.ok(
    leaked.findings.some(
      (x) => x.path === prefix + 'gems/leaked.txt' && x.category === 'possible GitHub token',
    ),
  );
  assert.ok(!JSON.stringify(leaked).includes(secret));
  put(prefix + 'gems/map.js', '//# sourceMappingURL=data:application/json;base64,e30=');
  assert.ok(
    auditReleasePayload(payload).findings.some(
      (x) => x.path === prefix + 'gems/map.js' && x.category === 'inline source map',
    ),
  );
  put('Contents/Resources/other/cert.pem', '-----BEGIN CERTIFICATE-----\nfixture\n');
  assert.ok(
    auditReleasePayload(payload).findings.some(
      (x) =>
        x.path === 'Contents/Resources/other/cert.pem' && x.category === 'excluded artifact type',
    ),
  );
});

function nativeArm64BundleFixture(content = Buffer.from([0xff, 0x80])) {
  const bytes = Buffer.alloc(256 + content.length);
  bytes.writeUInt32LE(0xfeedfacf, 0);
  bytes.writeUInt32LE(0x0100000c, 4);
  bytes.writeUInt32LE(8, 12);
  bytes.writeUInt32LE(1, 16);
  bytes.writeUInt32LE(72, 20);
  bytes.writeUInt32LE(0x85, 24);
  bytes.writeUInt32LE(0x19, 32);
  bytes.writeUInt32LE(72, 36);
  bytes.writeBigUInt64LE(BigInt(bytes.length), 64);
  bytes.writeBigUInt64LE(BigInt(bytes.length), 80);
  content.copy(bytes, 256);
  return bytes;
}

test('native vendored bundles are inspected without weakening text, secret or malformed-input denials', (t) => {
  const parent = realpathSync(tmpdir());
  const payload = mkdtempSync(join(parent, 'amble-native-bundle-'));
  t.after(() => {
    assert.equal(dirname(realpathSync(payload)), parent);
    rmSync(payload, { recursive: true, force: true });
  });
  const relative = 'Contents/Resources/fastlane/ruby/lib/native.bundle';
  const full = join(payload, relative);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, nativeArm64BundleFixture());
  const clean = auditReleasePayload(payload);
  assert.equal(clean.passed, true, JSON.stringify(clean.findings));
  assert.equal(clean.nativeBundleFiles, 1);
  assert.equal(clean.textFiles, 0);
  writeFileSync(full, 'console.log("textual Metro bundle");');
  const textual = auditReleasePayload(payload);
  assert.equal(textual.passed, true, JSON.stringify(textual.findings));
  assert.equal(textual.nativeBundleFiles, 0);
  assert.equal(textual.textFiles, 1);
  for (const content of [
    Buffer.from('sourceMappingURL=data:'),
    Buffer.from('sourceMappingURL', 'utf16le'),
    Buffer.from('{"sections":[]}'),
    Buffer.from('data:application/json,'),
  ]) {
    writeFileSync(full, nativeArm64BundleFixture(content));
    assert.ok(
      auditReleasePayload(payload).findings.some(
        (row) => row.path === relative && row.category === 'inline source map',
      ),
    );
  }
  const secret = 'ghp_' + 'x'.repeat(36);
  writeFileSync(full, nativeArm64BundleFixture(Buffer.from(secret)));
  const findings = auditReleasePayload(payload).findings;
  assert.ok(findings.some((row) => row.category === 'possible GitHub token'));
  assert.ok(!JSON.stringify(findings).includes(secret));
  writeFileSync(full, Buffer.from([0xff]));
  assert.ok(
    auditReleasePayload(payload).findings.some(
      (row) => row.category === 'unverifiable source-map policy',
    ),
  );
  writeFileSync(full, nativeArm64BundleFixture());
  const nonvendored = join(payload, 'native.bundle');
  writeFileSync(nonvendored, nativeArm64BundleFixture());
  writeFileSync(join(payload, 'runtime.js'), nativeArm64BundleFixture());
  for (const name of ['native.bundle', 'runtime.js'])
    assert.ok(
      auditReleasePayload(payload).findings.some(
        (row) => row.path === name && row.category === 'unverifiable source-map policy',
      ),
    );
});

test('caller dispatch retains missing and wrong text-provider denials without a fake native parser success', (t) => {
  const parent = realpathSync(tmpdir());
  const payload = mkdtempSync(join(parent, 'amble-native-dispatch-'));
  t.after(() => {
    assert.equal(dirname(realpathSync(payload)), parent);
    rmSync(payload, { recursive: true, force: true });
  });
  const full = join(payload, 'Contents/Resources/fastlane/native.bundle');
  mkdirSync(dirname(full), { recursive: true });
  const original = sourceMapPolicy.findings;
  try {
    for (const code of ['SOURCE_MAP_PARSER_UNAVAILABLE', 'SOURCE_MAP_PROVIDER_VERSION']) {
      let calls = 0;
      const denied = sourceMapPolicy.createPolicy({
        getParser() {
          calls++;
          throw new Error(code);
        },
      });
      sourceMapPolicy.findings = denied.findings;
      writeFileSync(full, nativeArm64BundleFixture());
      assert.equal(auditReleasePayload(payload).passed, true);
      assert.equal(calls, 0);
      writeFileSync(full, 'console.log("ordinary text bundle");');
      assert.ok(
        auditReleasePayload(payload).findings.some(
          (row) => row.category === 'unverifiable source-map policy',
        ),
      );
      assert.equal(calls, 1);
    }
  } finally {
    sourceMapPolicy.findings = original;
  }
});

function nativeX64BundleFixture(content) {
  const bytes = nativeArm64BundleFixture(content);
  bytes.writeUInt32LE(0x01000007, 4);
  bytes.writeUInt32LE(3, 8);
  return bytes;
}

test('native bundles are accepted only for the architecture of the audited application', (t) => {
  const parent = realpathSync(tmpdir());
  const payload = mkdtempSync(join(parent, 'amble-native-architecture-'));
  t.after(() => {
    assert.equal(dirname(realpathSync(payload)), parent);
    rmSync(payload, { recursive: true, force: true });
  });
  const relative = 'Contents/Resources/fastlane/ruby/lib/native.bundle';
  const full = join(payload, relative);
  mkdirSync(dirname(full), { recursive: true });
  const categories = (bytes, architecture) => {
    writeFileSync(full, bytes);
    return auditReleasePayload(payload, { architecture }).findings.map((row) => row.category);
  };
  const refused = ['unverifiable source-map policy'];
  assert.deepEqual(categories(nativeX64BundleFixture(), 'x64'), []);
  assert.deepEqual(categories(nativeArm64BundleFixture(), 'arm64'), []);
  assert.deepEqual(categories(nativeX64BundleFixture(), 'arm64'), refused);
  assert.deepEqual(categories(nativeX64BundleFixture(), undefined), refused);
  assert.deepEqual(categories(nativeArm64BundleFixture(), 'x64'), refused);
  for (const architecture of ['universal', 'ia32', '', 'constructor']) {
    assert.deepEqual(categories(nativeArm64BundleFixture(), architecture), refused);
    assert.deepEqual(categories(nativeX64BundleFixture(), architecture), refused);
  }
  const broken = (offset, value) => {
    const bytes = nativeX64BundleFixture();
    bytes.writeUInt32LE(value, offset);
    return bytes;
  };
  for (const [offset, value] of [
    [4, 0x00000007], // 32-bit x86
    [8, 0], // subtype of another CPU
    [8, 8], // x86_64h
    [12, 6], // dylib, not a bundle
    [24, 0x00200085], // unreviewed header flag
    [32, 0x7f], // unreviewed load command
  ])
    assert.deepEqual(categories(broken(offset, value), 'x64'), refused);
  assert.deepEqual(
    categories(nativeX64BundleFixture(Buffer.from('sourceMappingURL=data:')), 'x64'),
    ['inline source map'],
  );
  const secret = 'ghp_' + 'x'.repeat(36);
  assert.deepEqual(categories(nativeX64BundleFixture(Buffer.from(secret)), 'x64'), [
    'possible GitHub token',
  ]);
});
