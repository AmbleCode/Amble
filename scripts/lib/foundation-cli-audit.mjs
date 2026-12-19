import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { npmCliPath, sha256 } from './foundation-cli-distribution.mjs';
import { verifyCliArchiveResolution } from './foundation-cli-archive-policy.mjs';

export function auditPolicy(audit) {
  const counts = audit?.metadata?.vulnerabilities;
  if (
    !counts ||
    ['info', 'low', 'moderate', 'high', 'critical', 'total'].some(
      (key) => !Number.isSafeInteger(counts[key]) || counts[key] < 0,
    )
  )
    throw new Error('Installed dependency audit returned incomplete severity counts');
  return {
    passed: counts.high === 0 && counts.critical === 0,
    maximumSeverity: 'moderate',
    counts,
  };
}

export function validateInstalledInventory(entries, lock, manifest) {
  const root = entries.find((entry) => entry.location === '');
  if (root?.link || root?.name !== manifest.packageName || root?.version !== manifest.version)
    throw new Error('Installed CLI identity differs from the candidate');
  for (const [location, expected] of Object.entries(lock.packages)) {
    if (location) verifyCliArchiveResolution(location, expected);
  }
  for (const entry of entries) {
    if (!entry.location) continue;
    verifyCliArchiveResolution(entry.location, entry);
    const expected = lock.packages[entry.location];
    if (
      !expected ||
      entry.link ||
      entry.version !== expected.version ||
      entry.name !== (expected.name ?? entry.installName) ||
      entry.integrity !== expected.integrity ||
      entry.resolved !== expected.resolved
    )
      throw new Error(`Installed dependency differs from the published lock: ${entry.location}`);
  }
  for (const item of manifest.packages.filter((item) => item.library !== 'cli')) {
    if (
      !entries.some(
        (entry) =>
          entry.name === item.name &&
          entry.version === item.version &&
          entry.integrity === item.integrity,
      )
    )
      throw new Error(`Installed first-party archive binding is absent: ${item.name}`);
  }
  return [...entries].sort((left, right) => left.location.localeCompare(right.location));
}

// Load npm's own auditor beside the current npm CLI, rather than relying on a
// global shell command, a platform-specific installation path, or workspace deps.
export async function auditInstalledCliTree({
  cli,
  manifest,
  manifestSha256,
  candidateDirectory,
  output,
  cache,
}) {
  if (existsSync(output)) throw new Error('Audit output already exists; use a fresh receipt');
  const started = Date.now();
  const result = {
    schemaVersion: 1,
    passed: false,
    manifestSha256,
    source: manifest.source,
    registry: 'https://registry.npmjs.org/',
    installedDirectory: cli,
    node: process.version,
    platform: process.platform,
    arch: process.arch,
  };
  try {
    const require = createRequire(npmCliPath());
    const Arborist = require('@npmcli/arborist');
    const AuditReport = require(
      join(dirname(require.resolve('@npmcli/arborist')), 'audit-report.js'),
    );
    const options = {
      path: cli,
      registry: result.registry,
      cache,
      omit: ['dev'],
      audit: true,
      forceAuth: {},
      fetchRetries: 1,
      fetchTimeout: 30000,
    };
    const inputBytes = readFileSync(join(candidateDirectory, 'input-inventory.json'));
    if (sha256(inputBytes) !== manifest.source.inventorySha256)
      throw new Error('Audit candidate input inventory changed');
    const lockBytes = readFileSync(join(cli, 'npm-shrinkwrap.json'));
    const expectedLock = JSON.parse(inputBytes).find((item) => item.library === 'cli')?.shrinkwrap
      ?.sha256;
    if (!expectedLock || sha256(lockBytes) !== expectedLock)
      throw new Error('Installed CLI shrinkwrap differs from the candidate');
    const lock = JSON.parse(lockBytes);
    const tree = await new Arborist(options).loadActual();
    const entries = [...tree.inventory.values()].map((node) => ({
      location: node.location,
      name: node.package.name,
      installName: node.name,
      version: node.version,
      integrity: node.integrity,
      resolved: node.resolved,
      link: node.isLink,
    }));
    result.inventory = validateInstalledInventory(entries, lock, manifest);
    for (const item of manifest.packages) {
      const entry = result.inventory.find((entry) => entry.name === item.name);
      const installed = JSON.parse(readFileSync(join(cli, entry.location, 'package.json')));
      if (JSON.stringify(installed) !== JSON.stringify(item.manifest))
        throw new Error(`Installed first-party manifest differs: ${item.name}`);
    }
    result.inventorySha256 = sha256(JSON.stringify(result.inventory));
    result.shrinkwrapSha256 = sha256(lockBytes);
    const report = await AuditReport.load(tree, options);
    if (report.error)
      throw new Error(`Installed dependency audit failed: ${report.error.code ?? 'unknown'}`);
    result.audit = report.toJSON();
    result.policy = auditPolicy(result.audit);
    result.passed = result.policy.passed;
    if (!result.passed)
      throw new Error('Installed CLI dependency audit found high or critical vulnerabilities');
    return result;
  } catch (error) {
    result.error = error.message;
    throw error;
  } finally {
    result.durationSeconds = (Date.now() - started) / 1000;
    writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
  }
}
