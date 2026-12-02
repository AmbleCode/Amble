import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const owner = path.dirname(fileURLToPath(import.meta.url)),
  [flag, source, receipt] = process.argv.slice(2);
assert.equal(flag, '--reuse');
assert.ok(source && receipt);
assert.ok(!fs.existsSync(receipt));
const pins = JSON.parse(fs.readFileSync(path.join(owner, 'babel-runtime-pins.json'))),
  modules = path.join(owner, 'tooling/node_modules'),
  hash = (b) => createHash('sha256').update(b).digest('hex');
const stamp = (f) => {
  const s = fs.lstatSync(f, { bigint: true });
  assert.ok(s.isFile() && !s.isSymbolicLink());
  assert.equal(fs.realpathSync(f), path.resolve(f));
  return Object.fromEntries(
    ['dev', 'ino', 'size', 'mtimeNs', 'nlink', 'mode'].map((k) => [k, String(s[k])]),
  );
};
assert.equal(fs.realpathSync(source), path.resolve(source));
assert.equal(fs.realpathSync(modules), path.resolve(modules));
const proof = { result: 'PASS_QUALIFIED_ISOLATED_BABEL_PROVIDER', packages: {} };
for (const [name, selected] of Object.entries(pins.packages)) {
  const src = path.join(source, name),
    target = path.join(modules, name);
  assert.equal(fs.realpathSync(src), src);
  assert.ok(!fs.lstatSync(src).isSymbolicLink());
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.mkdirSync(target);
  const rows = {};
  for (const [relative, expected] of Object.entries(selected.files)) {
    const f = path.join(src, relative),
      before = stamp(f),
      b = fs.readFileSync(f);
    assert.equal(hash(b), expected);
    assert.deepEqual(stamp(f), before);
    const out = path.join(target, relative);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, b, { flag: 'wx' });
    rows[relative] = { before, sha256: expected, target: stamp(out) };
  }
  proof.packages[name] = { source: src, target, version: selected.version, files: rows };
}
const lookup = createRequire(path.join(owner, 'tooling/package.json')),
  entry = lookup.resolve('@babel/parser');
assert.equal(entry, path.join(modules, '@babel/parser/lib/index.js'));
assert.equal(lookup('@babel/parser'), lookup(entry));
assert.equal(typeof lookup(entry).parse, 'function');
proof.entry = entry;
for (const [_name, row] of Object.entries(proof.packages))
  for (const [rel, saved] of Object.entries(row.files)) {
    assert.deepEqual(stamp(path.join(row.source, rel)), saved.before);
    assert.equal(hash(fs.readFileSync(path.join(row.source, rel))), saved.sha256);
    assert.deepEqual(stamp(path.join(row.target, rel)), saved.target);
    assert.equal(hash(fs.readFileSync(path.join(row.target, rel))), saved.sha256);
  }
proof.firstTypes = lookup.resolve('@babel/types/package.json');
assert.equal(proof.firstTypes, path.join(modules, '@babel/types/package.json'));
fs.writeFileSync(receipt, JSON.stringify(proof, null, 2) + '\n', { flag: 'wx' });
console.log(
  JSON.stringify({ result: proof.result, entry, packages: Object.keys(proof.packages).length }),
);
