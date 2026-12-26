import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  buildInstructions,
  checkCheckout,
  checkSource,
  parseArguments,
  preflight,
} from './prepare-foundation-apple-test.mjs';

const stage = resolve('.');
const commit = 'a'.repeat(40);
function commandFixture(overrides = {}) {
  const calls = [];
  const execute = (command, args) => {
    calls.push([command, args]);
    if (command !== 'git') return 'available';
    const operation = args.slice(2).join(' ');
    return (
      overrides[operation] ??
      {
        'rev-parse --show-toplevel': stage,
        'rev-parse HEAD': commit,
        'rev-parse --abbrev-ref HEAD': 'HEAD',
        'status --porcelain --untracked-files=all': '',
        'remote get-url origin': 'git@github.com:AmbleCode/Amble.git',
      }[operation]
    );
  };
  return { execute, calls };
}

test('requires explicit pinned staging and target; rejects publication flags', () => {
  assert.deepEqual(parseArguments(['--stage', stage, '--commit', commit, '--target', 'ios']), {
    stage,
    commit,
    target: 'ios',
  });
  for (const args of [
    [],
    ['--publish'],
    ['--stage', stage, '--commit', 'main', '--target', 'ios'],
  ]) {
    assert.throws(() => parseArguments(args));
  }
});

test('denies wrong commit, mutable or dirty source and unapproved remote without exposing URLs', () => {
  for (const override of [
    { 'rev-parse HEAD': 'b'.repeat(40) },
    { 'rev-parse --abbrev-ref HEAD': 'main' },
    { 'status --porcelain --untracked-files=all': ' M source.js' },
    { 'remote get-url origin': 'https://github.com/AmbleCode/amble-releases.git' },
    { 'remote get-url origin': 'https://SECRET@github.com/AmbleCode/Amble.git' },
  ]) {
    assert.throws(
      () => checkCheckout(stage, commit, commandFixture(override).execute),
      (error) => !error.message.includes('SECRET'),
    );
  }
});

test('checks current source without evaluating Expo config or reading credentials', () => {
  const paths = [];
  assert.equal(
    checkSource(stage, (path) => {
      paths.push(path);
      return readFileSync(path, 'utf8');
    }).iosBundleIdentifier,
    'net.lyrestudio.lyre',
  );
  assert.equal(paths.length, 5);
  assert.ok(paths.every((path) => !/secrets|credentials|eas\.json/i.test(path)));
  assert.throws(
    () =>
      checkSource(stage, (path) =>
        readFileSync(path, 'utf8').replace('publish: null', 'publish: github'),
      ),
    /packaging hooks/,
  );
});

test('accepts the build:package desktop build script and refuses one that can publish', () => {
  const withBuild = (build) => (path) => {
    const text = readFileSync(path, 'utf8');
    if (!/desktop[\\/]package\.json$/.test(path)) return text;
    const json = JSON.parse(text);
    json.scripts.build = build;
    return JSON.stringify(json);
  };
  assert.ok(
    checkSource(
      stage,
      withBuild('npm --prefix ../.. run build:server:clean && npm run build:package -- --publish never'),
    ),
  );
  assert.throws(
    () => checkSource(stage, withBuild('npm run build:package -- --publish always')),
    /non-publishing build command/,
  );
});

test('preflight invokes only Git reads and tool probes, never emitted build commands', () => {
  const fixture = commandFixture();
  const result = preflight(
    { stage, commit, target: 'ios' },
    { platform: 'darwin', arch: 'arm64', canonical: (path) => path, execute: fixture.execute },
  );
  assert.equal(result.preflightOnly, true);
  assert.equal(result.repository, 'AmbleCode/Amble');
  assert.deepEqual(
    fixture.calls.filter(([command]) => command !== 'git'),
    [
      ['npm', ['--version']],
      ['xcodebuild', ['-version']],
      ['xcrun', ['--find', 'clang']],
      ['pod', ['--version']],
    ],
  );
  assert.throws(() => preflight({ stage, commit, target: 'ios' }, { platform: 'win32' }), /macOS/);
});

test('commands retain explicit unsigned desktop policy and manual non-submission iOS signing', () => {
  const desktop = buildInstructions({
    stage: "/tmp/Amble's stage",
    target: 'desktop',
    arch: 'arm64',
  }).join('\n');
  assert.ok(desktop.includes("cd '/tmp/Amble'\\''s stage/app'"));
  assert.match(desktop, /--publish never -c\.mac\.identity=null -c\.mac\.notarize=false/);
  assert.match(desktop, /packaged-app-smoke\.js/);
  assert.ok(desktop.includes('mac-arm64/Amble.app'));
  const ios = buildInstructions({ stage, target: 'ios', arch: 'arm64' }).join('\n');
  assert.match(ios, /APP_VARIANT=production/);
  for (const command of ios
    .split('\n')
    .filter((line) => /expo prebuild|xcodebuild -workspace/.test(line)))
    assert.match(command, /EXPO_PUBLIC_AMBLE_QA_PHONE_PREVIEW=1/);
  assert.match(ios, /verify-foundation-ios-native-graph\.mjs/);
  assert.match(ios, /CODE_SIGN_STYLE=Manual/);
  assert.ok(
    !ios
      .split('\n')
      .filter((line) => !line.startsWith('#'))
      .join('\n')
      .includes('-allowProvisioningUpdates'),
  );
  assert.doesNotMatch(desktop + ios, /eas submit|release:desktop|gh release|6758887924/);
});
