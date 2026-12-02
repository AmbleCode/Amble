import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const [mode, input, receipt] = process.argv.slice(2);
if (mode === '--reuse-jsx') {
  assert.ok(input && receipt);
  const source = fs.realpathSync(input);
  assert.ok(fs.lstatSync(source).isDirectory() && !fs.lstatSync(source).isSymbolicLink());
  const names = ['LICENSE', 'README.md', 'index.d.ts', 'index.js', 'package.json', 'xhtml.js'];
  assert.deepEqual(fs.readdirSync(source).sort(), [...names].sort());
  const metadata = JSON.parse(fs.readFileSync(path.join(source, 'package.json')));
  assert.equal(metadata.name, 'acorn-jsx');
  assert.equal(metadata.version, '5.3.2');
  assert.equal(metadata.peerDependencies.acorn, '^6.0.0 || ^7.0.0 || ^8.0.0');
  const manifest = JSON.parse(fs.readFileSync(path.join(here, 'tooling/package.json')));
  const lock = JSON.parse(fs.readFileSync(path.join(here, 'tooling/package-lock.json')));
  assert.equal(manifest.dependencies.acorn, '8.16.0');
  assert.equal(manifest.dependencies['acorn-jsx'], '5.3.2');
  assert.equal(lock.packages['node_modules/acorn-jsx'].version, '5.3.2');
  assert.ok(/^sha512-/.test(lock.packages['node_modules/acorn-jsx'].integrity));
  const modules = path.join(here, 'tooling/node_modules');
  assert.ok(fs.lstatSync(modules).isDirectory() && !fs.lstatSync(modules).isSymbolicLink());
  assert.equal(fs.realpathSync(modules), modules);
  const target = path.join(modules, 'acorn-jsx');
  const before = capture(source);
  fs.mkdirSync(target); // CreateNew physical package; never replace an existing installation.
  for (const name of names)
    fs.copyFileSync(path.join(source, name), path.join(target, name), fs.constants.COPYFILE_EXCL);
  const targetFiles = capture(target);
  for (const name of names) assert.equal(targetFiles[name].sha256, before[name].sha256);
  const require = createRequire(import.meta.url);
  const acorn = require(path.join(modules, 'acorn'));
  const peer = createRequire(path.join(target, 'package.json'))('acorn');
  assert.equal(peer, acorn, 'JSX_PEER_MODULE_IDENTITY');
  assert.equal(peer.Parser, acorn.Parser, 'JSX_PEER_PARSER_IDENTITY');
  const lexer = require('./index.cjs').createLexicalParser(acorn, require(target), peer, metadata);
  const tokens = lexer.tokenizer('<A/>', { ecmaVersion: 'latest' });
  while (tokens.getToken().type.label !== 'eof') {
    /* consume the exact extended lexer */
  }
  assert.deepEqual(capture(source), before);
  fs.writeFileSync(
    receipt,
    JSON.stringify(
      {
        result: 'PASS_BUILD_ONLY_PHYSICAL_JSX_PLUGIN_SAME_ACORN',
        source,
        target,
        sourceFiles: before,
        targetFiles,
        pluginVersion: metadata.version,
        peerVersion: acorn.version,
        samePeerModule: peer === acorn,
        samePeerParser: peer.Parser === acorn.Parser,
        sourceStable: true,
        noDonorMutation: true,
        lockIntegrity: lock.packages['node_modules/acorn-jsx'].integrity,
      },
      null,
      2,
    ) + '\n',
    { flag: 'wx' },
  );
  process.exit(0);
}
assert.equal(mode, '--reuse');
assert.ok(input && receipt);
const source = fs.realpathSync(input);
const metadata = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8'));
assert.equal(metadata.name, 'acorn');
assert.equal(metadata.version, '8.16.0');
const manifest = JSON.parse(fs.readFileSync(path.join(here, 'tooling/package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(here, 'tooling/package-lock.json'), 'utf8'));
assert.equal(manifest.dependencies.acorn, '8.16.0');
assert.equal(lock.packages['node_modules/acorn'].version, '8.16.0');
assert.ok(/^sha512-/.test(lock.packages['node_modules/acorn'].integrity));
function capture(dir, prefix = '') {
  const rows = {};
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name),
      name = prefix + entry.name;
    assert.ok(!entry.isSymbolicLink(), 'PARSER_SOURCE_LINK_DENIED');
    if (entry.isDirectory()) Object.assign(rows, capture(file, name + '/'));
    else {
      assert.ok(entry.isFile());
      const s = fs.lstatSync(file, { bigint: true }),
        bytes = fs.readFileSync(file);
      rows[name] = {
        bytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        dev: String(s.dev),
        ino: String(s.ino),
        mtimeNs: String(s.mtimeNs),
        nlink: String(s.nlink),
      };
    }
  }
  return rows;
}
const before = capture(source),
  parent = path.join(here, 'tooling');
assert.equal(fs.realpathSync(parent), parent);
assert.ok(fs.lstatSync(parent).isDirectory() && !fs.lstatSync(parent).isSymbolicLink());
const modules = path.join(parent, 'node_modules');
fs.mkdirSync(modules); // CreateNew: never replace an existing tool installation.
const target = path.join(modules, 'acorn');
fs.symlinkSync(source, target, process.platform === 'win32' ? 'junction' : 'dir');
assert.equal(fs.realpathSync(target), source);
const require = createRequire(import.meta.url);
assert.equal(require(target).version, '8.16.0');
assert.deepEqual(capture(source), before);
fs.writeFileSync(
  receipt,
  JSON.stringify(
    {
      result: 'PASS_BUILD_ONLY_NATURAL_PARSER_LINK',
      source,
      target,
      parserVersion: '8.16.0',
      lockIntegrity: lock.packages['node_modules/acorn'].integrity,
      sourceFiles: before,
      sourceStable: true,
      noDonorMutation: true,
    },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
);
