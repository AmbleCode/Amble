import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  QUALIFIED_XLSX_ARCHIVE,
  verifyCliArchiveResolution,
  verifyCliSourceArchivePolicy,
} from './foundation-cli-archive-policy.mjs';

const approved = {
  name: 'xlsx',
  version: '0.20.3',
  resolved: 'https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz',
  integrity:
    'sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==',
};
const source = () => ({
  lock: {
    lockfileVersion: 3,
    packages: {
      'node_modules/xlsx': { ...approved, license: 'Apache-2.0' },
      'packages/document-readers': { dependencies: { xlsx: approved.resolved } },
    },
  },
  readers: { dependencies: { xlsx: approved.resolved } },
});

test('the sole archive exception is exactly the existing source-lock artifact and declaration', () => {
  assert.deepEqual(QUALIFIED_XLSX_ARCHIVE, approved);
  assert.equal(Object.isFrozen(QUALIFIED_XLSX_ARCHIVE), true);
  const lock = JSON.parse(readFileSync(new URL('../../app/package-lock.json', import.meta.url)));
  const readers = JSON.parse(
    readFileSync(new URL('../../app/packages/document-readers/package.json', import.meta.url)),
  );
  assert.deepEqual(verifyCliSourceArchivePolicy(lock, readers), approved);
  assert.doesNotThrow(() => verifyCliArchiveResolution('node_modules/xlsx', approved));
  assert.doesNotThrow(() =>
    verifyCliArchiveResolution('node_modules/reader/node_modules/xlsx', approved),
  );
  assert.doesNotThrow(() =>
    verifyCliArchiveResolution('node_modules/@scope/reader/node_modules/xlsx', {
      ...approved,
      installName: 'xlsx',
    }),
  );
  const withoutName = { ...approved };
  delete withoutName.name;
  assert.doesNotThrow(() => verifyCliArchiveResolution('node_modules/xlsx', withoutName));
});

test('xlsx identity, exact version and full SHA512 cannot be relaxed or aliased', () => {
  for (const change of [
    { name: 'other' },
    { installName: 'other' },
    { version: '0.18.5' },
    { version: '0.20.2' },
    { version: '0.20.4' },
    { integrity: undefined },
    { integrity: '' },
    { integrity: approved.integrity.slice(0, -1) },
    { integrity: approved.integrity + ' sha512-other' },
    { integrity: approved.integrity.replace('oLDq', 'aLDq') },
    { link: true },
  ])
    assert.throws(
      () => verifyCliArchiveResolution('node_modules/xlsx', { ...approved, ...change }),
      /source-locked artifact/,
    );
  for (const location of [
    'node_modules/renamed',
    'node_modules/@scope/xlsx',
    'node_modules/../node_modules/xlsx',
    'node_modules//xlsx',
    String.raw`node_modules\xlsx`,
  ])
    assert.throws(() => verifyCliArchiveResolution(location, approved), /source-locked artifact/);
});

test('the exception denies every alternate address including equivalent URL spellings', () => {
  for (const resolved of [
    'https://registry.npmjs.org/xlsx/-/xlsx-0.20.3.tgz',
    'https://registry.npmjs.org/xlsx/-/xlsx-0.18.5.tgz',
    'https://mirror.invalid/xlsx-0.20.3.tgz',
    approved.resolved.replace('https:', 'http:'),
    approved.resolved.replace('cdn.sheetjs.com', 'CDN.sheetjs.com'),
    approved.resolved.replace('cdn.sheetjs.com', 'cdn.sheetjs.com:443'),
    approved.resolved.replace('cdn.sheetjs.com', 'cdn.sheetjs.com.evil.invalid'),
    approved.resolved.replace('https://', 'https://user:nonsecret@'),
    approved.resolved.replace('https://', 'https://user@'),
    approved.resolved.replace('/xlsx-0.20.3/', '/other/'),
    approved.resolved.replace('xlsx-0.20.3.tgz', 'xlsx-0.20.4.tgz'),
    approved.resolved.replace('/xlsx-0.20.3.tgz', '/%78lsx-0.20.3.tgz'),
    approved.resolved + '?',
    approved.resolved + '?cache=1',
    approved.resolved + '#',
    approved.resolved + '#fragment',
    approved.resolved + '\n',
    undefined,
  ])
    assert.throws(
      () => verifyCliArchiveResolution('node_modules/xlsx', { ...approved, resolved }),
      /source-locked artifact/,
    );
  assert.throws(() =>
    verifyCliArchiveResolution('node_modules/other', { ...approved, name: 'other' }),
  );
});

test('ordinary npm dependencies and fixed registry behavior retain their existing policy', () => {
  assert.doesNotThrow(() =>
    verifyCliArchiveResolution('node_modules/ordinary', {
      version: '1.2.3',
      resolved: 'https://registry.npmjs.org/ordinary/-/ordinary-1.2.3.tgz',
    }),
  );
  for (const resolved of [
    'https://cdn.sheetjs.com/other.tgz',
    'https://cdn.sheetjs.com/xlsx-0.20.2/xlsx-0.20.2.tgz',
    'https://elsewhere.invalid/ordinary.tgz',
    'https://user:nonsecret@registry.npmjs.org/ordinary.tgz',
    'https://registry.npmjs.org/ordinary.tgz?cache=1',
    'https://registry.npmjs.org/ordinary.tgz#fragment',
  ])
    assert.throws(() =>
      verifyCliArchiveResolution('node_modules/ordinary', { version: '1.2.3', resolved }),
    );
});

test('source declaration, matching workspace metadata and license remain prerequisites', () => {
  for (const mutate of [
    ({ lock }) => (lock.lockfileVersion = 2),
    ({ lock }) => delete lock.packages['node_modules/xlsx'],
    ({ lock }) => (lock.packages['node_modules/xlsx'].integrity = 'sha512-different'),
    ({ lock }) => (lock.packages['node_modules/xlsx'].version = '0.18.5'),
    ({ lock }) => (lock.packages['node_modules/xlsx'].license = 'UNKNOWN'),
    ({ lock }) => (lock.packages['packages/document-readers'].dependencies.xlsx = '0.18.5'),
    ({ readers }) => (readers.dependencies.xlsx = 'https://mirror.invalid/xlsx.tgz'),
  ]) {
    const inputs = source();
    mutate(inputs);
    assert.throws(() => verifyCliSourceArchivePolicy(inputs.lock, inputs.readers));
  }
  const inputs = source();
  const before = structuredClone(inputs);
  assert.deepEqual(verifyCliSourceArchivePolicy(inputs.lock, inputs.readers), approved);
  assert.deepEqual(inputs, before, 'policy must not rewrite source pins');
});
