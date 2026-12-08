import { createHash } from 'node:crypto';
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  readdirSync,
  realpathSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { auditReleasePayload } from './audit-release-payload.mjs';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const contained = (root, target) => {
  const path = relative(root, target);
  return path === '' || (!path.startsWith('..') && !isAbsolute(path));
};

function removeMirror(mirror, parent) {
  if (dirname(realpathSync(mirror)) !== parent) {
    throw new Error('Unexpected audit temporary directory.');
  }
  rmSync(mirror, { recursive: true });
}

// Electron framework indirections only.
export function inventoryMacosPayload(app) {
  if (lstatSync(app).isSymbolicLink() || !lstatSync(app).isDirectory()) {
    throw new Error('Expected a real macOS application directory.');
  }
  const root = realpathSync(app);
  const files = [];
  const links = [];
  const names = new Set();
  function walk(directory, prefix = '') {
    for (const name of readdirSync(directory).sort()) {
      const full = join(directory, name);
      const path = prefix + name;
      const key = path.normalize('NFD').toUpperCase().toLowerCase();
      if (names.has(key)) throw new Error('Case or Unicode macOS payload alias denied.');
      names.add(key);
      const stat = lstatSync(full);
      if (stat.isSymbolicLink()) {
        const match = /^Contents\/Frameworks\/([^/]+)\.framework\/(Versions\/Current|[^/]+)$/.exec(
          path,
        );
        if (!match) throw new Error('Unreviewed macOS payload link location.');
        const [, framework, member] = match;
        if (
          ![
            framework,
            'Resources',
            'Libraries',
            'Helpers',
            'Headers',
            'Modules',
            'Versions/Current',
          ].includes(member)
        ) {
          throw new Error('Unreviewed macOS framework link member.');
        }
        const target = readlinkSync(full);
        if (isAbsolute(target) || /^[A-Za-z]:|^\\\\/.test(target)) {
          throw new Error('Absolute macOS framework link denied.');
        }
        const expected = member === 'Versions/Current' ? 'A' : `Versions/Current/${member}`;
        if (target.replaceAll('\\', '/') !== expected) {
          throw new Error('Unexpected macOS framework link target.');
        }
        let resolved;
        try {
          resolved = realpathSync(full);
        } catch {
          throw new Error('Dangling or cyclic macOS framework link denied.');
        }
        if (!contained(join(root, 'Contents/Frameworks', `${framework}.framework`), resolved)) {
          throw new Error('Escaping macOS framework link denied.');
        }
        links.push({ path, target, resolved: relative(root, resolved).replaceAll('\\', '/') });
      } else if (stat.isDirectory()) walk(full, path + '/');
      else if (stat.isFile())
        files.push({ path, bytes: stat.size, sha256: hash(readFileSync(full)) });
      else throw new Error('Unsupported macOS payload entry.');
    }
  }
  walk(root);
  if (!files.length) throw new Error('Empty macOS payload denied.');
  return { files, links };
}

export function auditMacosPayload(app, { audit = auditReleasePayload, architecture } = {}) {
  const root = realpathSync(app);
  const before = inventoryMacosPayload(app);
  const parent = realpathSync(tmpdir());
  const mirror = mkdtempSync(join(parent, 'amble-macos-payload-audit-'));
  let copies = 0;
  try {
    // The unchanged auditor sees every original regular file once, including every framework
    // target. Links are separately validated above; nothing in the original app is rewritten.
    for (const file of before.files) {
      const original = join(root, file.path);
      const target = join(mirror, file.path);
      mkdirSync(dirname(target), { recursive: true });
      // macOS may forbid hard links to Electron resources. Independent copies also
      // preserve the original inode/link metadata throughout the audit.
      copyFileSync(original, target);
      copies++;
      if (hash(readFileSync(target)) !== file.sha256)
        throw new Error('Audit materialization changed bytes.');
    }
    const payload = audit(mirror, { architecture });
    if (JSON.stringify(inventoryMacosPayload(app)) !== JSON.stringify(before)) {
      throw new Error('Original macOS payload changed during audit.');
    }
    return {
      schemaVersion: 1,
      ...payload,
      frameworkLinks: before.links,
      filesSha256: hash(JSON.stringify(before.files)),
      materialization: { hardlinks: 0, copies },
    };
  } finally {
    removeMirror(mirror, parent);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 3 && process.argv.length !== 4)
      throw new Error('Supply one macOS application directory and optionally its architecture.');
    const result = auditMacosPayload(resolve(process.argv[2]), { architecture: process.argv[3] });
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    process.exitCode = result.passed ? 0 : 1;
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
