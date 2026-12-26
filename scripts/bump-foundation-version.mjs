import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Keep one version across the desktop shell, the app and the workspace lock. A
// version that reaches only some of them is how an installed build ends up
// reporting a release it is not running: Electron reads the desktop package, the
// daemon mirrors it, and the renderer bundle reads amble-version.json. A stable
// bump also advances the Play counter (amble-version.json androidVersionCode) by
// one: merging it to main starts the mobile release lane, and every Play upload
// needs a new code (owner decision 2026-12-02). Private -test bumps leave it alone.
// The iOS build number is assigned per upload from App Store Connect.
export const versionFiles = {
  desktop: 'app/packages/desktop/package.json',
  app: 'app/packages/app/amble-version.json',
  lock: 'app/package-lock.json',
};

// Apple's regional age policy names the release it was reviewed for, and the Apple
// release refuses a build whose version differs. A stable bump moves it with the rest.
export const agePolicyFile = 'app/packages/app/age-assurance-policy.json';

const buildVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-test)?$/;
const lockWorkspaceKey = 'packages/desktop';

// The VS Code extensions publish with every stable release, under its version.
const extensions = ['app/packages/vscode', 'app/packages/vscode-agents'];

export function staleExtensions(root, version) {
  return extensions.filter((directory) => {
    const manifest = readJson(join(root, directory, 'package.json'));
    const changelog = readFileSync(join(root, directory, 'CHANGELOG.md'), 'utf8').replace(/\r\n/g, '\n');
    return manifest.version !== version || !changelog.includes(`\n## ${version}\n`);
  });
}

// package.json names the version once; its lock names it for the root twice, at the top.
function bumpExtensions(root, version) {
  for (const directory of extensions) {
    const manifestPath = join(root, directory, 'package.json');
    const lockPath = join(root, directory, 'package-lock.json');
    const previous = readJson(manifestPath).version;
    const field = `"version": "${previous}"`;
    writeFileSync(manifestPath, readFileSync(manifestPath, 'utf8').replace(field, `"version": "${version}"`));
    let lock = readFileSync(lockPath, 'utf8');
    for (let entry = 0; entry < 2; entry += 1) lock = lock.replace(field, `"version": "${version}"`);
    writeFileSync(lockPath, lock);
  }
}

// Private test builds share the packaging checks; public release admission stays
// with the stable-only publisher.
export function isFoundationBuildVersion(version) {
  return typeof version === 'string' && buildVersion.test(version);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

// Replace a single JSON integer field without reformatting the rest of the file.
function replaceIntegerField(text, field, value, path) {
  const pattern = new RegExp(`("${field}"\\s*:\\s*)\\d+`);
  const matches = text.match(new RegExp(pattern.source, 'g')) ?? [];
  assert.equal(matches.length, 1, `Expected exactly one "${field}" field in ${path}.`);
  return text.replace(pattern, `$1${value}`);
}

// Replace a single JSON string field without reformatting the rest of the file.
function replaceStringField(text, field, value, path) {
  const pattern = new RegExp(`("${field}"\\s*:\\s*")[^"]*(")`);
  const matches = text.match(new RegExp(pattern.source, 'g')) ?? [];
  assert.equal(matches.length, 1, `Expected exactly one "${field}" field in ${path}.`);
  return text.replace(pattern, `$1${value}$2`);
}

// The lock repeats "version" for every dependency, so scope the replacement to
// the one workspace entry that must track the desktop package.
function replaceWorkspaceVersion(text, value, path) {
  const start = text.indexOf(`"${lockWorkspaceKey}": {`);
  assert.notEqual(start, -1, `Missing ${lockWorkspaceKey} in ${path}.`);
  const end = text.indexOf('\n    }', start);
  assert.notEqual(end, -1, `Unterminated ${lockWorkspaceKey} entry in ${path}.`);
  const block = text.slice(start, end);
  const next = replaceStringField(block, 'version', value, `${path}:${lockWorkspaceKey}`);
  return text.slice(0, start) + next + text.slice(end);
}

function readLockVersion(root) {
  const lock = readJson(join(root, versionFiles.lock));
  const version = lock.packages?.[lockWorkspaceKey]?.version;
  assert.equal(typeof version, 'string', `Missing ${lockWorkspaceKey} in ${versionFiles.lock}.`);
  return version;
}

export function readFoundationVersions(root) {
  const desktop = readJson(join(root, versionFiles.desktop));
  const app = readJson(join(root, versionFiles.app));
  return {
    desktopVersion: desktop.version,
    appVersion: app.version,
    lockVersion: readLockVersion(root),
    androidVersionCode: app.androidVersionCode,
  };
}

export function staleAgePolicy(root, version) {
  const path = join(root, agePolicyFile);
  if (!existsSync(path) || version.endsWith('-test')) return false;
  return readJson(path).releaseVersion !== version;
}

export function checkFoundationVersions(root) {
  const versions = readFoundationVersions(root);
  return {
    ...versions,
    aligned:
      versions.desktopVersion === versions.appVersion &&
      versions.desktopVersion === versions.lockVersion,
  };
}

export function bumpFoundationVersion(version, root) {
  assert.ok(isFoundationBuildVersion(version), 'Use a stable x.y.z or private x.y.z-test version.');
  const before = readFoundationVersions(root);
  const desktopPath = join(root, versionFiles.desktop);
  const appPath = join(root, versionFiles.app);
  const lockPath = join(root, versionFiles.lock);
  // Build all three replacements before writing any file so a malformed input
  // cannot leave the version files out of step.
  const nextDesktop = replaceStringField(
    readFileSync(desktopPath, 'utf8'),
    'version',
    version,
    versionFiles.desktop,
  );
  const nextApp = replaceStringField(
    readFileSync(appPath, 'utf8'),
    'version',
    version,
    versionFiles.app,
  );
  const nextLock = replaceWorkspaceVersion(
    readFileSync(lockPath, 'utf8'),
    version,
    versionFiles.lock,
  );
  assert.match(
    String(before.androidVersionCode),
    /^\d+$/,
    'androidVersionCode must be an integer.',
  );
  const stable = !version.endsWith('-test');
  const androidVersionCode = stable ? before.androidVersionCode + 1 : before.androidVersionCode;
  const nextAppWithCode = stable
    ? replaceIntegerField(nextApp, 'androidVersionCode', androidVersionCode, versionFiles.app)
    : nextApp;
  writeFileSync(desktopPath, nextDesktop);
  writeFileSync(appPath, nextAppWithCode);
  writeFileSync(lockPath, nextLock);
  if (stable) {
    bumpExtensions(root, version);
    const policyPath = join(root, agePolicyFile);
    if (existsSync(policyPath)) {
      writeFileSync(
        policyPath,
        replaceStringField(readFileSync(policyPath, 'utf8'), 'releaseVersion', version, agePolicyFile),
      );
    }
  }
  return {
    previousDesktopVersion: before.desktopVersion,
    previousAppVersion: before.appVersion,
    previousLockVersion: before.lockVersion,
    version,
    previousAndroidVersionCode: before.androidVersionCode,
    androidVersionCode,
  };
}

export function parseArguments(args) {
  const options = { check: false, version: undefined, root: undefined };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === '--check') options.check = true;
    else if (argument === '--root') {
      const value = args[index + 1];
      assert.ok(value && !value.startsWith('--'), 'Use --root PATH.');
      options.root = value;
      index += 1;
    } else if (argument.startsWith('--')) {
      throw new Error(`Unknown argument: ${argument}`);
    } else {
      assert.equal(options.version, undefined, 'Use one version.');
      options.version = argument;
    }
  }
  return options;
}

const followUps = ({ previousAndroidVersionCode, androidVersionCode }) => [
  previousAndroidVersionCode === androidVersionCode
    ? `androidVersionCode stays ${androidVersionCode} (private -test version).`
    : `androidVersionCode: ${previousAndroidVersionCode} -> ${androidVersionCode} (Play upload counter).`,
  'Add a changelog entry for this version to both VS Code extensions.',
  'Review the Apple age policy updates in app/packages/app/age-assurance-policy.json; releaseVersion now names this release.',
  'iOS build number is assigned per upload from App Store Connect; it is not stored in these files.',
  'Merging a stable bump to main starts the mobile release (.github/workflows/mobile-release.yml).',
];

function main(args) {
  const options = parseArguments(args);
  const root = options.root
    ? resolve(options.root)
    : join(dirname(fileURLToPath(import.meta.url)), '..');
  if (options.check) {
    const result = checkFoundationVersions(root);
    if (!result.aligned) {
      process.stderr.write(
        `Version files disagree: desktop ${result.desktopVersion}, app ${result.appVersion}, lock ${result.lockVersion}\n`,
      );
      process.exitCode = 1;
      return;
    }
    const stale = result.desktopVersion.endsWith('-test') ? [] : staleExtensions(root, result.desktopVersion);
    if (stale.length) {
      process.stderr.write(
        `Set the version and add a "## ${result.desktopVersion}" changelog entry in: ${stale.join(', ')}\n`,
      );
      process.exitCode = 1;
      return;
    }
    if (staleAgePolicy(root, result.desktopVersion)) {
      process.stderr.write(`Set releaseVersion to ${result.desktopVersion} in ${agePolicyFile}\n`);
      process.exitCode = 1;
      return;
    }
    process.stdout.write(`Version files agree: ${result.desktopVersion}\n`);
    return;
  }
  assert.ok(
    options.version,
    'Use node scripts/bump-foundation-version.mjs <x.y.z[-test]> or --check.',
  );
  const result = bumpFoundationVersion(options.version, root);
  process.stdout.write(
    [
      `desktop version: ${result.previousDesktopVersion} -> ${result.version}`,
      `app version:     ${result.previousAppVersion} -> ${result.version}`,
      `lock version:    ${result.previousLockVersion} -> ${result.version}`,
      ...followUps(result),
      '',
    ].join('\n'),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
