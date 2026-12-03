'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { assert, sha256 } = require('./policy.cjs');

function relativePath(value) {
  assert(
    typeof value === 'string' &&
      value.length > 0 &&
      !path.isAbsolute(value) &&
      !/[\\:\x00-\x1f]/.test(value) &&
      value.split('/').every((part) => part && part !== '.' && part !== '..'),
    'MAS_SNAPSHOT_PATH_INVALID',
  );
  return value;
}

function contained(root, file) {
  const value = path.relative(root, file);
  return (
    value === '' ||
    (!value.startsWith(`..${path.sep}`) && value !== '..' && !path.isAbsolute(value))
  );
}

function real(file) {
  assert(fs.realpathSync(file) === path.resolve(file), 'MAS_SNAPSHOT_ALIAS_DENIED');
  return file;
}

function stamp(info) {
  return ['dev', 'ino', 'size', 'mode', 'nlink', 'mtimeNs', 'ctimeNs']
    .map((key) => String(info[key]))
    .join(':');
}

function readPhysical(file) {
  const before = fs.lstatSync(file, { bigint: true });
  assert(before.isFile() && !before.isSymbolicLink(), 'MAS_SNAPSHOT_FILE_REQUIRED');
  real(file);
  const handle = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
  try {
    assert(
      stamp(fs.fstatSync(handle, { bigint: true })) === stamp(before),
      'MAS_INPUT_CHANGED_DURING_READ',
    );
    const bytes = fs.readFileSync(handle);
    assert(
      stamp(fs.fstatSync(handle, { bigint: true })) === stamp(before) &&
        stamp(fs.lstatSync(file, { bigint: true })) === stamp(before),
      'MAS_INPUT_CHANGED_DURING_READ',
    );
    return { bytes, info: before, stamp: stamp(before) };
  } finally {
    fs.closeSync(handle);
  }
}

function physicalInventory(root, { readonly = false } = {}) {
  real(root);
  const entries = [],
    identities = [],
    aliases = new Set();
  function walk(directory, prefix = '') {
    const before = fs.lstatSync(directory, { bigint: true });
    assert(before.isDirectory() && !before.isSymbolicLink(), 'MAS_SNAPSHOT_DIRECTORY_REQUIRED');
    if (readonly) assert((before.mode & 0o222n) === 0n, 'MAS_SNAPSHOT_WRITABLE');
    for (const name of fs.readdirSync(directory).sort()) {
      const local = relativePath(prefix + name);
      const folded = local.normalize('NFD').toLowerCase();
      assert(!aliases.has(folded), 'MAS_SNAPSHOT_NAME_ALIAS');
      aliases.add(folded);
      const file = path.join(directory, name),
        info = fs.lstatSync(file, { bigint: true });
      assert(!info.isSymbolicLink(), 'MAS_SNAPSHOT_LINK_DENIED');
      if (info.isDirectory()) {
        entries.push({ path: local, kind: 'directory' });
        walk(file, `${local}/`);
      } else {
        const input = readPhysical(file);
        assert(input.info.nlink === 1n, 'MAS_SNAPSHOT_HARDLINK_DENIED');
        if (readonly) assert((input.info.mode & 0o222n) === 0n, 'MAS_SNAPSHOT_WRITABLE');
        entries.push({
          path: local,
          kind: 'file',
          mode: Number(input.info.mode & 0o777n),
          bytes: input.bytes.length,
          sha256: sha256(input.bytes),
        });
        identities.push({ path: local, stamp: input.stamp });
      }
    }
    assert(
      stamp(fs.lstatSync(directory, { bigint: true })) === stamp(before),
      'MAS_INPUT_CHANGED_DURING_READ',
    );
    identities.push({ path: prefix || '.', stamp: stamp(before) });
  }
  walk(root);
  return { entries, identitiesSha256: sha256(JSON.stringify(identities)) };
}

function seal(root) {
  for (const name of fs.readdirSync(root)) {
    const file = path.join(root, name),
      info = fs.lstatSync(file);
    assert(!info.isSymbolicLink(), 'MAS_SNAPSHOT_LINK_DENIED');
    if (info.isDirectory()) seal(file);
    else {
      assert(info.isFile() && info.nlink === 1, 'MAS_SNAPSHOT_FILE_REQUIRED');
      fs.chmodSync(file, info.mode & 0o111 ? 0o555 : 0o444);
    }
  }
  fs.chmodSync(root, 0o555);
}

function writeNew(file, bytes, mode = 0o644) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, bytes, { flag: 'wx', mode });
}

module.exports = {
  relativePath,
  contained,
  real,
  stamp,
  readPhysical,
  physicalInventory,
  seal,
  writeNew,
};
