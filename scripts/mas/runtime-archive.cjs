'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { assert, sha256 } = require('./policy.cjs');
const { relativePath, contained, readPhysical, real } = require('./physical-inputs.cjs');

function runtimeName(version, arch) {
  assert(
    /^\d+\.\d+\.\d+$/.test(version) && ['arm64', 'x64'].includes(arch),
    'MAS_RUNTIME_TARGET_INVALID',
  );
  return `electron-v${version}-mas-${arch}.zip`;
}

function assertRuntimePin(archive, checksums, { version, arch, pin }) {
  assert(
    pin &&
      /^[a-f0-9]{64}$/.test(pin.sha256 ?? '') &&
      /^[a-f0-9]{64}$/.test(pin.checksumsSha256 ?? ''),
    'MAS_RUNTIME_PIN_UNAVAILABLE',
  );
  const name = runtimeName(version, arch);
  assert(path.basename(archive) === name, 'MAS_RUNTIME_ARCHIVE_NAME_MISMATCH');
  const sum = readPhysical(checksums).bytes;
  assert(sha256(sum) === pin.checksumsSha256, 'MAS_RUNTIME_CHECKSUMS_MISMATCH');
  const rows = sum
    .toString('utf8')
    .split(/\r?\n/)
    .filter((line) => line.endsWith(` ${name}`) || line.endsWith(` *${name}`));
  assert(
    rows.length === 1 && rows[0].match(/^[a-f0-9]{64} [ *]/)?.[0].slice(0, 64) === pin.sha256,
    'MAS_RUNTIME_OFFICIAL_CHECKSUM_MISMATCH',
  );
  assert(sha256(readPhysical(archive).bytes) === pin.sha256, 'MAS_RUNTIME_ARCHIVE_MISMATCH');
  return {
    version,
    arch,
    filename: name,
    sha256: pin.sha256,
    checksumsSha256: pin.checksumsSha256,
    url: `https://github.com/electron/electron/releases/download/v${version}/${name}`,
  };
}

function assertFrameworkLink(name, target) {
  const match =
    /^Electron\.app\/Contents\/Frameworks\/([^/]+)\.framework\/(Versions\/Current|[^/]+)$/.exec(
      name,
    );
  assert(match, 'MAS_RUNTIME_LINK_LOCATION_DENIED');
  const [, framework, member] = match;
  assert(
    [
      framework,
      'Resources',
      'Libraries',
      'Helpers',
      'Headers',
      'Modules',
      'Versions/Current',
    ].includes(member),
    'MAS_RUNTIME_LINK_MEMBER_DENIED',
  );
  assert(
    target === (member === 'Versions/Current' ? 'A' : `Versions/Current/${member}`),
    'MAS_RUNTIME_LINK_TARGET_DENIED',
  );
}

function archiveInventory(archive, yauzl) {
  return new Promise((resolve, reject) => {
    yauzl.open(
      archive,
      {
        lazyEntries: true,
        autoClose: true,
        decodeStrings: true,
        validateEntrySizes: true,
        strictFileNames: true,
      },
      (error, zip) => {
        if (error) return reject(error);
        const records = new Map(),
          explicit = new Set(),
          aliases = new Map();
        let total = 0,
          ended = false;
        const fail = (reason) => {
          if (!ended) {
            ended = true;
            zip.close();
            reject(reason);
          }
        };
        zip.on('error', fail);
        function add(record, isExplicit) {
          const name = relativePath(record.path),
            folded = name.normalize('NFD').toLowerCase();
          assert(!aliases.has(folded) || aliases.get(folded) === name, 'MAS_RUNTIME_NAME_ALIAS');
          aliases.set(folded, name);
          assert(!isExplicit || !explicit.has(name), 'MAS_RUNTIME_DUPLICATE_MEMBER');
          const prior = records.get(name);
          assert(
            !prior || (prior.kind === 'directory' && record.kind === 'directory'),
            'MAS_RUNTIME_MEMBER_COLLISION',
          );
          records.set(name, record);
          if (isExplicit) explicit.add(name);
          const parent = path.posix.dirname(name);
          if (parent !== '.') add({ path: parent, kind: 'directory' }, false);
        }
        zip.on('entry', (entry) => {
          (async () => {
            const directory = entry.fileName.endsWith('/'),
              name = directory ? entry.fileName.slice(0, -1) : entry.fileName;
            relativePath(name);
            const mode = entry.externalFileAttributes >>> 16,
              type = mode & 0o170000;
            assert(
              !(entry.generalPurposeBitFlag & 1) && (mode & 0o6000) === 0,
              'MAS_RUNTIME_MEMBER_TYPE_DENIED',
            );
            assert(
              entry.uncompressedSize <= 1024 ** 3 &&
                (total += entry.uncompressedSize) <= 4 * 1024 ** 3,
              'MAS_RUNTIME_ARCHIVE_LIMIT',
            );
            if (directory) {
              assert(!type || type === 0o040000, 'MAS_RUNTIME_MEMBER_TYPE_DENIED');
              add({ path: name, kind: 'directory' }, true);
              return;
            }
            assert(
              !type || type === 0o100000 || type === 0o120000,
              'MAS_RUNTIME_MEMBER_TYPE_DENIED',
            );
            const stream = await new Promise((done, failed) =>
              zip.openReadStream(entry, (issue, result) => (issue ? failed(issue) : done(result))),
            );
            const hash = createHash('sha256'),
              chunks = [];
            let bytes = 0;
            for await (const chunk of stream) {
              hash.update(chunk);
              bytes += chunk.length;
              if (type === 0o120000) {
                assert(bytes <= 4096, 'MAS_RUNTIME_LINK_LIMIT');
                chunks.push(chunk);
              }
            }
            assert(bytes === entry.uncompressedSize, 'MAS_RUNTIME_MEMBER_SIZE_MISMATCH');
            if (type === 0o120000) {
              const target = Buffer.concat(chunks).toString('utf8');
              assertFrameworkLink(name, target);
              add({ path: name, kind: 'link', target }, true);
            } else
              add(
                { path: name, kind: 'file', bytes, mode: mode & 0o777, sha256: hash.digest('hex') },
                true,
              );
          })().then(() => zip.readEntry(), fail);
        });
        zip.on('end', () => {
          if (!ended) {
            ended = true;
            resolve([...records.values()].sort((a, b) => a.path.localeCompare(b.path, 'en')));
          }
        });
        zip.readEntry();
      },
    );
  });
}

function extractedInventory(root) {
  real(root);
  const records = [];
  function walk(directory, prefix = '') {
    for (const name of fs.readdirSync(directory).sort()) {
      const file = path.join(directory, name),
        local = relativePath(prefix + name),
        info = fs.lstatSync(file);
      if (info.isSymbolicLink()) {
        const target = fs.readlinkSync(file);
        assertFrameworkLink(local, target);
        const frameworkRoot = path.join(root, local.split('/').slice(0, 4).join('/'));
        assert(contained(frameworkRoot, fs.realpathSync(file)), 'MAS_RUNTIME_LINK_ESCAPE');
        records.push({ path: local, kind: 'link', target });
      } else if (info.isDirectory()) {
        records.push({ path: local, kind: 'directory' });
        walk(file, `${local}/`);
      } else {
        const input = readPhysical(file);
        assert(input.info.nlink === 1n, 'MAS_RUNTIME_HARDLINK_DENIED');
        records.push({
          path: local,
          kind: 'file',
          bytes: input.bytes.length,
          mode: Number(input.info.mode & 0o777n),
          sha256: sha256(input.bytes),
        });
      }
    }
  }
  walk(root);
  return records.sort((a, b) => a.path.localeCompare(b.path, 'en'));
}

function compareExtraction(expected, actual) {
  assert(JSON.stringify(expected) === JSON.stringify(actual), 'MAS_RUNTIME_EXTRACTION_MISMATCH');
  return sha256(JSON.stringify(actual));
}

module.exports = {
  runtimeName,
  assertRuntimePin,
  assertFrameworkLink,
  archiveInventory,
  extractedInventory,
  compareExtraction,
};
