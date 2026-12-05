import { runRecordedBuild } from './lib/foundation-build-diagnostics.mjs';
import { lstatSync, readFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { auditPackagedImageArtifacts } from '../app/packages/desktop/e2e/packaged-image-smoke.js';
import { auditReleasePayload } from './audit-release-payload.mjs';
import { verifyWindowsProductName, verifyWindowsUnsigned } from './foundation-release-helpers.mjs';
import { isFoundationBuildVersion } from './bump-foundation-version.mjs';
import {
  auditLegalResources,
  executeDesktopCandidate,
  foundation,
  sha256,
  parseArguments,
} from './lib/foundation-desktop-candidate.mjs';
export {
  verifyFrozenSource,
  verifyPreparedDependencies,
  parseArguments,
} from './lib/foundation-desktop-candidate.mjs';

// The composed package script itself already ends with
// `electron-builder --config electron-builder.updates.cjs --publish never`.
// Do not forward another --publish here: a repeated flag parses as an array, which
// electron-builder treats as publish-on-tag and then requires GH_TOKEN.
export const buildArguments = [
  'run',
  'build:desktop:win:updates',
  '--',
  '--win',
  'nsis',
  'zip',
  '--x64',
  '-c.forceCodeSigning=false',
];

export function auditCandidate(
  stage,
  {
    audit = auditReleasePayload,
    unsigned = verifyWindowsUnsigned,
    productName = verifyWindowsProductName,
    images = auditPackagedImageArtifacts,
    releaseDirectory,
  } = {},
) {
  const desktop = join(stage, foundation, 'packages/desktop');
  const pkg = JSON.parse(readFileSync(join(desktop, 'package.json'), 'utf8'));
  if (!isFoundationBuildVersion(pkg.version))
    throw new Error('Stable or private test candidate version required.');
  if (
    releaseDirectory !== undefined &&
    (typeof releaseDirectory !== 'string' || !isAbsolute(releaseDirectory))
  )
    throw new Error('Candidate release directory must be an absolute path.');
  const release =
    releaseDirectory === undefined ? join(desktop, 'release') : resolve(releaseDirectory);
  const releaseStat = lstatSync(release);
  if (!releaseStat.isDirectory() || releaseStat.isSymbolicLink())
    throw new Error('Candidate release directory must be a real directory.');
  const unpacked = join(release, 'win-unpacked');
  const payload = audit(unpacked);
  if (!payload.passed)
    throw new Error('Candidate payload audit failed; no candidate acceptance recorded.');
  const legalFiles = auditLegalResources(stage, unpacked);
  const checker = '../app/packages/desktop/e2e/packaged-image-smoke.js';
  if (
    !readFileSync(new URL(checker, import.meta.url)).equals(
      readFileSync(join(stage, 'scripts', checker)),
    )
  )
    throw new Error('Packaged image checker differs from frozen source.');
  const imageArtifacts = images({
    appPath: unpacked,
    platform: 'win32',
    arch: 'x64',
    sourceFeaturePath: join(
      stage,
      foundation,
      'packages/server/dist/server/features/file-previews/image-input',
    ),
    sourceProtectionPath: join(
      stage,
      foundation,
      'packages/desktop/scripts/source-protection/index.cjs',
    ),
  });
  // Both Windows targets use the existing win.artifactName template.
  const names = [`Amble-Setup-${pkg.version}-x64.exe`, `Amble-Setup-${pkg.version}-x64.zip`];
  const executable = join(unpacked, 'Amble.exe');
  unsigned(executable);
  // The installer title, shortcuts and exe properties all come from productName.
  productName(executable);
  unsigned(join(release, names[0]));
  const artifacts = [...names, 'win-unpacked/Amble.exe', 'win-unpacked/resources/app.asar'].map(
    (name) => {
      const full = join(release, name);
      const stat = lstatSync(full);
      if (!stat.isFile() || stat.isSymbolicLink() || !stat.size)
        throw new Error('Candidate artifact is missing or invalid.');
      return { name, bytes: stat.size, sha256: sha256(readFileSync(full)) };
    },
  );
  return {
    version: pkg.version,
    payload,
    legalFiles,
    imageArtifacts,
    signing: 'NotSigned',
    artifacts,
  };
}

export function main(args) {
  return executeCandidate(parseArguments(args));
}

export function executeCandidate(options, { runBuild, audit = auditCandidate } = {}) {
  if (process.platform !== 'win32' || process.arch !== 'x64')
    throw new Error('Windows x64 host required for mandatory packaged smoke.');
  return executeDesktopCandidate(options, {
    toolingFiles: [
      'package-foundation-windows.mjs',
      'lib/foundation-build-diagnostics.mjs',
      'audit-release-payload.mjs',
      'audit-packaged-personal-data.mjs',
      'lib/packaged-personal-data.cjs',
      'lib/native-bundle-source-map-policy.cjs',
      'lib/source-map-policy/index.cjs',
      'lib/source-map-policy/package.json',
      'lib/source-map-policy/prepare-parser.mjs',
      'lib/source-map-policy/tooling/package.json',
      'lib/source-map-policy/tooling/package-lock.json',
      'check-desktop-package.mjs',
      'foundation-release-helpers.mjs',
      'check-paseo-updates.mjs',
      'bump-foundation-version.mjs',
      '../app/packages/desktop/e2e/packaged-image-smoke.js',
      '../app/packages/desktop/e2e/packaged-image-probe.cjs',
    ],
    command: 'cmd.exe',
    args: ['/d', '/s', '/c', 'npm ' + buildArguments.join(' ')],
    audit,
    requiredSmoke: [
      'Packaged desktop smoke passed:',
      'Packaged image smoke passed: win32/validated; text=usable; cleanup=complete',
    ],
    runBuild: runBuild ?? runRecordedBuild,
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await main(process.argv.slice(2));
  } catch {
    console.error(
      'Candidate preparation, build or audit failed; no acceptance recorded. Check frozen staging prerequisites and local evidence.',
    );
    process.exitCode = 1;
  }
}
