import { createRequire } from 'node:module';
import { lstatSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { auditReleasePayload } from './audit-release-payload.mjs';
import { auditIosPayload } from './audit-foundation-ios-payload.mjs';
import rules from './lib/packaged-personal-data.cjs';

const { scanArchiveEntries } = rules;
const asar = createRequire(import.meta.url)('@electron/asar');

// Guard for a published build: scan the packaged app.asar (or a full unpacked
// payload, including its extraResources) for personal/dev/secret patterns and
// fail loudly. Reports names and categories only, never matched values.
export function auditPackagedPersonalData(target, { asarModule = asar, ios } = {}) {
  const resolved = resolve(target);
  const stat = lstatSync(resolved);
  if (ios) {
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw new Error('Expected an iOS app directory.');
    const result = auditIosPayload(resolved, resolve(ios.legalSource), { signing: ios.signing });
    return { target: resolved, ...result };
  }
  if (stat.isFile()) {
    if (!/\.asar$/i.test(resolved))
      throw new Error('Expected an app.asar file or an unpacked payload directory.');
    const findings = scanArchiveEntries(resolved, asarModule);
    return { target: resolved, passed: findings.length === 0, findings };
  }
  if (!stat.isDirectory())
    throw new Error('Expected an app.asar file or an unpacked payload directory.');
  const result = auditReleasePayload(resolved);
  return { target: resolved, passed: result.passed, findings: result.findings };
}

export function main(args) {
  const isIos = args.length === 5 && args[0] === '--ios';
  if (args.length !== 1 && !isIos)
    throw new Error('Expected one app.asar file or unpacked payload directory.');
  const result = isIos
    ? auditPackagedPersonalData(args[1], {
        ios: {
          legalSource: args[2],
          signing: { settingsDirectory: resolve(args[3]), version: args[4] },
        },
      })
    : auditPackagedPersonalData(args[0]);
  console.log(JSON.stringify(result, null, 2));
  if (!result.passed) {
    console.error(
      `PACKAGED PERSONAL DATA GUARD FAILED: ${result.findings.length} finding(s). Refusing to ship.`,
    );
    process.exitCode = 1;
    return result;
  }
  console.log('Packaged personal data guard passed.');
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main(process.argv.slice(2));
  } catch {
    console.error(
      'Packaged personal data guard could not complete; no pass recorded. Supply one app.asar or unpacked directory.',
    );
    process.exitCode = 1;
  }
}
