#!/usr/bin/env node
// Keep nix/npm-deps.hash in step with app/package-lock.json.
//
// The hash is `fetchNpmDeps`'s view of the lockfile. Amble keeps its own copy so
// the workflow updates an Amble-owned file rather than Paseo's
// app/nix/npm-deps.hash.
//
//   node scripts/update-nix-hash.mjs            print the computed hash (no write)
//   node scripts/update-nix-hash.mjs --dry-run  same; explicit spelling
//   node scripts/update-nix-hash.mjs --check    exit 1 when the hash is stale
//   node scripts/update-nix-hash.mjs --write    write nix/npm-deps.hash
//
// Requires `nix` on PATH. No other build tool is needed.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const lockFile = path.join(root, 'app', 'package-lock.json');
const flakeLockFile = path.join(root, 'flake.lock');
const hashFile = path.join(root, 'nix', 'npm-deps.hash');

const args = new Set(process.argv.slice(2));
if (args.has('--help') || args.has('-h')) {
  console.log(
    [
      'Usage: node scripts/update-nix-hash.mjs [--dry-run|--check|--write]',
      '  (default)  print the computed hash without writing',
      '  --dry-run  same as the default',
      '  --check    exit 1 when nix/npm-deps.hash is stale',
      '  --write    update nix/npm-deps.hash',
    ].join('\n'),
  );
  process.exit(0);
}
const check = args.has('--check');
const write = args.has('--write');
const dryRun = args.has('--dry-run') || (!check && !write);

function fail(message) {
  console.error(message);
  process.exit(1);
}

function nixpkgsRevision() {
  const lock = JSON.parse(readFileSync(flakeLockFile, 'utf8'));
  const locked = lock?.nodes?.nixpkgs?.locked;
  if (!locked?.owner || !locked?.repo || !locked?.rev) {
    fail(`flake.lock has no locked nixpkgs revision: ${flakeLockFile}`);
  }
  return `github:${locked.owner}/${locked.repo}/${locked.rev}`;
}

function readCurrentHash() {
  try {
    return readFileSync(hashFile, 'utf8').trim();
  } catch {
    return '';
  }
}

function computeHash() {
  const nixpkgs = nixpkgsRevision();
  let output;
  try {
    output = execFileSync(
      'nix',
      ['shell', `${nixpkgs}#prefetch-npm-deps`, '-c', 'prefetch-npm-deps', lockFile],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
  } catch (error) {
    if (error.code === 'ENOENT') fail('`nix` is not on PATH; this check needs Nix.');
    console.error('prefetch-npm-deps failed:');
    console.error(error.stderr?.toString() ?? error.message);
    process.exit(1);
  }
  const hash = output.trim().split(/\s+/).pop();
  if (!/^sha256-/.test(hash ?? '')) fail(`Unexpected dependency hash: ${output}`);
  return hash;
}

const current = readCurrentHash();
const computed = computeHash();

console.log(`app/package-lock.json -> ${computed}`);

if (computed === current) {
  console.log('nix/npm-deps.hash is up to date.');
  process.exit(0);
}

if (check) {
  fail(
    [
      'nix/npm-deps.hash is stale.',
      `  current:  ${current || '<missing>'}`,
      `  computed: ${computed}`,
      'Run `node scripts/update-nix-hash.mjs --write`.',
    ].join('\n'),
  );
}

if (dryRun) {
  console.log('Dry run: no file changed. Re-run with --write to update it.');
  process.exit(0);
}

writeFileSync(hashFile, `${computed}\n`);
console.log(`Updated nix/npm-deps.hash: ${current || '<missing>'} -> ${computed}`);
