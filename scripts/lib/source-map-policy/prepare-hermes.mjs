import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const here = path.dirname(import.meta.filename);
const [mode, parserSource, estreeSource, receipt] = process.argv.slice(2);
assert.equal(mode, '--reuse');
assert.ok(parserSource && estreeSource && receipt);
const pins = JSON.parse(fs.readFileSync(path.join(here, 'hermes-runtime-pins.json')));
const lock = JSON.parse(fs.readFileSync(path.join(here, 'tooling/package-lock.json')));
const modules = path.join(here, 'tooling/node_modules');
if (!fs.existsSync(modules)) fs.mkdirSync(modules);
assert.ok(fs.lstatSync(modules).isDirectory() && !fs.lstatSync(modules).isSymbolicLink());
assert.equal(fs.realpathSync(modules), modules);
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
function capture(base, selected) {
  assert.ok(fs.lstatSync(base).isDirectory() && !fs.lstatSync(base).isSymbolicLink());
  assert.equal(fs.realpathSync(base), path.resolve(base));
  return Object.fromEntries(
    Object.entries(selected.files).map(([relative, expected]) => {
      const file = path.join(base, relative);
      const before = fs.lstatSync(file, { bigint: true });
      assert.ok(before.isFile() && !before.isSymbolicLink());
      assert.equal(fs.realpathSync(file), file);
      const bytes = fs.readFileSync(file);
      const row = {
        sha256: sha(bytes),
        bytes: bytes.length,
        ino: String(before.ino),
        dev: String(before.dev),
        mtimeNs: String(before.mtimeNs),
        nlink: String(before.nlink),
      };
      assert.equal(row.sha256, expected);
      const after = fs.lstatSync(file, { bigint: true });
      assert.equal(String(after.ino), row.ino);
      assert.equal(String(after.mtimeNs), row.mtimeNs);
      return [relative, row];
    }),
  );
}
const packages = {};
for (const [name, input] of [
  ['hermes-parser', parserSource],
  ['hermes-estree', estreeSource],
]) {
  const source = fs.realpathSync(input),
    selected = pins.packages[name];
  const manifest = JSON.parse(fs.readFileSync(path.join(source, 'package.json')));
  assert.equal(manifest.name, name);
  assert.equal(manifest.version, '0.29.1');
  assert.equal(lock.packages['node_modules/' + name].version, '0.29.1');
  assert.ok(/^sha512-/.test(lock.packages['node_modules/' + name].integrity));
  const before = capture(source, selected),
    target = path.join(modules, name);
  fs.mkdirSync(target); // CreateNew: no replacement or donor mutation.
  for (const relative of Object.keys(selected.files)) {
    const file = path.join(target, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(path.join(source, relative), file, fs.constants.COPYFILE_EXCL);
  }
  const targetFiles = capture(target, selected);
  assert.deepEqual(capture(source, selected), before);
  packages[name] = { source, target, sourceFiles: before, targetFiles, version: manifest.version };
}
const require = createRequire(path.join(modules, 'hermes-parser/package.json'));
assert.equal(
  require.resolve('hermes-estree/package.json'),
  path.join(modules, 'hermes-estree/package.json'),
);
const selectedRequire = createRequire(path.join(here, 'tooling/package.json'));
assert.equal(
  selectedRequire.resolve('hermes-parser'),
  path.join(modules, 'hermes-parser/dist/index.js'),
);
const provider = selectedRequire('hermes-parser');
assert.equal(provider, require(path.join(modules, 'hermes-parser')));
assert.equal(typeof provider.parse, 'function');
for (const [name, row] of Object.entries(packages))
  assert.deepEqual(capture(row.target, pins.packages[name]), row.targetFiles);
fs.writeFileSync(
  receipt,
  JSON.stringify(
    {
      result: 'PASS_EXACT_PHYSICAL_HERMES_PROVIDER_ONLY',
      packages,
      sameSelectedProvider: true,
      dependencyFirstSourceExact: true,
      sourceStable: true,
      noDonorMutation: true,
      policyIntegrated: false,
    },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
);
console.log(
  JSON.stringify({
    result: 'PASS_EXACT_PHYSICAL_HERMES_PROVIDER_ONLY',
    packages: 2,
    files: Object.values(packages).reduce((n, p) => n + Object.keys(p.targetFiles).length, 0),
  }),
);
