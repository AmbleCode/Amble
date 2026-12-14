import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { previewCliRegistry, npmTarballPath } from './foundation-cli-registry.mjs';
import {
  verifyCliArchiveResolution,
  verifyCliSourceArchivePolicy,
} from './foundation-cli-archive-policy.mjs';
import {
  isolatedEnvironment,
  npmCliPath,
  runCommand,
  sha256,
} from './foundation-cli-distribution.mjs';

export function publicCliShrinkwrap(lock, packages) {
  if (lock.lockfileVersion !== 3 || !lock.packages?.[''])
    throw new Error('Unexpected npm lockfile schema');
  const result = structuredClone(lock);
  const seen = new Set();
  for (const [path, entry] of Object.entries(result.packages)) {
    if (path === '') continue;
    if (path.split('/').includes('..') || entry.link)
      throw new Error('Invalid CLI lockfile package path or link');
    const alias = /(?:^|\/)node_modules\/@getpaseo\/([^/]+)$/.exec(path);
    if (alias) {
      const item = packages.find((value) => value.library === alias[1]);
      if (
        !item ||
        entry.name !== item.name ||
        entry.version !== item.version ||
        entry.integrity !== item.integrity
      )
        throw new Error('CLI lockfile first-party identity or integrity differs');
      entry.resolved = `https://registry.npmjs.org/${npmTarballPath(item)}`;
      seen.add(item.library);
    }
    verifyCliArchiveResolution(path, entry);
    if (/(?:^|\/)node_modules\/adm-zip$/.test(path) && entry.version !== '0.6.1')
      throw new Error('CLI lockfile lost the qualified adm-zip override');
  }
  if (packages.some((item) => !seen.has(item.library)))
    throw new Error('CLI lockfile omitted a first-party runtime');
  return result;
}

const QUALIFIED_ADM_ZIP = { 'onnxruntime-node@1.31.1': { 'adm-zip': '0.6.1' } };

// adm-zip must resolve to the reviewed 0.6.1. Either the root manifest pins it for
// onnxruntime-node 1.31.1, or (since the Paseo base dropped that override) the source lock
// proves onnxruntime-node 1.31.1 itself requires ^0.6.0 and is locked to 0.6.1. Resolution
// always pins 0.6.1, and the shipped shrinkwrap is checked for it separately.
export function qualifiedResolutionOverrides(rootManifest, sourceLock) {
  const overrides = rootManifest.overrides;
  if (overrides?.['onnxruntime-node@1.31.1']?.['adm-zip'] === '0.6.1') return overrides;
  const onnx = sourceLock.packages?.['node_modules/onnxruntime-node'];
  const zip = sourceLock.packages?.['node_modules/adm-zip'];
  if (
    onnx?.version !== '1.31.1' ||
    onnx.dependencies?.['adm-zip'] !== '^0.6.0' ||
    zip?.version !== '0.6.1' ||
    zip.resolved !== 'https://registry.npmjs.org/adm-zip/-/adm-zip-0.6.1.tgz'
  )
    throw new Error('Qualified foundation dependency override is missing');
  return { ...overrides, ...QUALIFIED_ADM_ZIP };
}

export async function prepareCliShrinkwrap(stage, packages, output, foundation) {
  // Check the owning source declarations before npm resolves any dependency.
  // Its acquired integrity must pass the same policy before a public lock exists.
  const sourceLockBytes = readFileSync(join(foundation, 'package-lock.json'));
  const readersBytes = readFileSync(join(foundation, 'packages/document-readers/package.json'));
  const archivePolicy = verifyCliSourceArchivePolicy(
    JSON.parse(sourceLockBytes),
    JSON.parse(readersBytes),
  );
  const rootManifestPath = join(foundation, 'package.json');
  const rootBytes = readFileSync(rootManifestPath);
  const overrides = qualifiedResolutionOverrides(
    JSON.parse(rootBytes),
    JSON.parse(sourceLockBytes),
  );
  const manifestPath = join(stage, 'package.json');
  const manifest = JSON.parse(readFileSync(manifestPath));
  const resolutionManifest = { ...manifest, overrides };
  writeFileSync(manifestPath, JSON.stringify(resolutionManifest, null, 2) + '\n');
  const registry = await previewCliRegistry({ packages }, output);
  try {
    const resolved = await runCommand(
      process.execPath,
      [
        npmCliPath(),
        'install',
        '--package-lock-only',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--userconfig',
        join(output, 'public.npmrc'),
        '--registry',
        registry.url,
        '--loglevel=warn',
      ],
      {
        cwd: stage,
        env: isolatedEnvironment(),
        receipt: join(output, 'resolve-cli-lock.json'),
        timeout: 300000,
      },
    );
    if (resolved.exitCode !== 0)
      throw new Error('CLI dependency lock resolution failed; see receipt');
    const lock = publicCliShrinkwrap(
      JSON.parse(readFileSync(join(stage, 'package-lock.json'))),
      packages,
    );
    const bytes = Buffer.from(JSON.stringify(lock, null, 2) + '\n');
    writeFileSync(join(stage, 'npm-shrinkwrap.json'), bytes);
    return {
      source: rootManifestPath,
      sourceSha256: sha256(rootBytes),
      sha256: sha256(bytes),
      overrides,
      packages: Object.keys(lock.packages).length - 1,
      archivePolicy: {
        xlsx: archivePolicy,
        sourceLockSha256: sha256(sourceLockBytes),
        documentReadersManifestSha256: sha256(readersBytes),
      },
    };
  } finally {
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    writeFileSync(
      join(output, 'lock-registry-requests.json'),
      JSON.stringify(registry.requests, null, 2) + '\n',
    );
    await new Promise((done) => registry.server.close(done));
  }
}
