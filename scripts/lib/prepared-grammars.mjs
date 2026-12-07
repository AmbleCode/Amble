// The Markdown highlight grammars and tree-sitter runtime are restored by the package's own install step into
// two ignored folders. A release build may use them only when every file matches the committed inventory:
// nothing extra, nothing missing, no links, no changed bytes.
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const packageRelative = 'app/packages/react-native-enriched-markdown';
export const vendorRelative = `${packageRelative}/cpp/highlight/vendor`;
export const inventoryRelative = `${packageRelative}/cpp/highlight/vendor-inventory.json`;
export const preparedRoots = ['grammars', 'tree-sitter'];

function walk(base, relative, files) {
  const directory = join(base, relative);
  for (const name of readdirSync(directory).sort()) {
    const child = relative ? `${relative}/${name}` : name;
    const info = lstatSync(join(base, child));
    if (info.isSymbolicLink()) throw new Error(`Prepared grammar input is a link: ${child}`);
    if (info.isDirectory()) walk(base, child, files);
    else if (info.isFile()) {
      const bytes = readFileSync(join(base, child));
      files.push({ path: child, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
    } else throw new Error(`Prepared grammar input is not a regular file: ${child}`);
  }
}

export function collectPreparedGrammars(root) {
  const vendor = join(root, vendorRelative);
  const files = [];
  for (const name of preparedRoots) {
    if (!existsSync(join(vendor, name))) continue;
    if (!lstatSync(join(vendor, name)).isDirectory()) throw new Error(`Prepared grammar root is not a directory: ${name}`);
    walk(vendor, name, files);
  }
  return files;
}

export function readPreparedInventory(root) {
  const inventory = JSON.parse(readFileSync(join(root, inventoryRelative), 'utf8'));
  if (inventory.schemaVersion !== 1 || !Array.isArray(inventory.files) || !inventory.files.length)
    throw new Error('Prepared grammar inventory is invalid.');
  return inventory;
}

export function writePreparedInventory(root) {
  const files = collectPreparedGrammars(root);
  const text = JSON.stringify({ schemaVersion: 1, roots: preparedRoots, files }, null, 2) + '\n';
  writeFileSync(join(root, inventoryRelative), text);
  return files.length;
}

// Throws unless the restored folders equal the inventory. With required=false an absent restore is allowed;
// anything present must still match exactly.
export function verifyPreparedGrammars(root, { required = false } = {}) {
  const actual = collectPreparedGrammars(root);
  if (!actual.length) {
    if (required) throw new Error('Markdown highlight grammars are not restored; run the package install step.');
    return { present: false, files: 0 };
  }
  const expected = readPreparedInventory(root).files;
  if (actual.length !== expected.length) throw new Error('Prepared grammar files differ from the committed inventory.');
  for (let index = 0; index < expected.length; index++) {
    const a = actual[index];
    const e = expected[index];
    if (a.path !== e.path || a.bytes !== e.bytes || a.sha256 !== e.sha256)
      throw new Error(`Prepared grammar input differs from the committed inventory: ${a.path}`);
  }
  return { present: true, files: actual.length };
}
