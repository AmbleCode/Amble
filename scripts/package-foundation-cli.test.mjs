import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  lstatSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import {
  copyDistributionTree,
  applyRuntimeNamespace,
  adaptRuntimeNamespace,
  applyReleaseVersion,
  forbiddenDistributionPath,
  installedPackagePath,
  isolatedEnvironment,
  cliBundleAdaptations,
  sourcePackageName,
  releaseVersionAdaptations,
  releaseVersions,
  runtimeNamespaceAdaptations,
  distributionManifest,
  packageName,
  publishLibraries,
  readArguments,
  runCommand,
} from './lib/foundation-cli-distribution.mjs';
import { foundationVersion, installedCliDirectory } from './smoke-foundation-cli.mjs';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  publicCliShrinkwrap,
  prepareCliShrinkwrap,
  qualifiedResolutionOverrides,
} from './lib/foundation-cli-lock.mjs';
import { previewCliRegistry } from './lib/foundation-cli-registry.mjs';
import { auditPolicy, validateInstalledInventory } from './lib/foundation-cli-audit.mjs';
import {
  recordWebUiBuild,
  verifyWebUiBuild,
  webUiExportEnvironment,
  webUiSourceDigest,
  webUiCompiledDigest,
  assertWebUiInputsUnchanged,
  recordWebUiMetroInputs,
  verifyWebUiMetroInputs,
  webUiPublicCopies,
  WEB_UI_PUBLIC_FILES,
  webUiToolchainFiles,
} from '../app/scripts/daemon-web-ui-assets.mjs';

test('actual installed browser toolchain binds Node builtins to its runtime and includes transformer implementations', () => {
  const files = webUiToolchainFiles(join(process.cwd(), 'app'));
  assert.ok(files.includes(process.execPath));
  assert.ok(files.some((file) => file.includes('metro-transform-worker')));
  assert.ok(
    files.some((file) => file.includes('react-native-unistyles') && file.includes('plugin')),
  );
});

test('normal public manifest rejects unexpected ignored or untracked copies', () => {
  const directory = mkdtempSync(join(tmpdir(), 'amble-web-ui-public-'));
  try {
    for (const file of WEB_UI_PUBLIC_FILES) {
      mkdirSync(join(directory, dirname(file)), { recursive: true });
      writeFileSync(join(directory, file), 'reviewed fixture');
    }
    assert.equal(webUiPublicCopies(directory).length, WEB_UI_PUBLIC_FILES.length - 1);
    writeFileSync(join(directory, 'untracked-private-note.txt'), 'must never be copied');
    assert.throws(() => webUiPublicCopies(directory), /WEB_UI_PUBLIC_MANIFEST_CHANGED/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
import { execFileSync } from 'node:child_process';

test('browser export uses fixed production controls and only reviewed public account configuration', () => {
  const result = webUiExportEnvironment({
    PATH: 'tools',
    EXPO_NO_DOTENV: '0',
    NODE_ENV: 'test',
    PASEO_WEB_PLATFORM: 'vscode',
    NODE_AUTH_TOKEN: 'private-fixture',
    EXPO_PUBLIC_UNKNOWN: 'unreviewed',
  });
  assert.equal(result.EXPO_NO_DOTENV, '1');
  assert.equal(result.NODE_ENV, 'production');
  assert.equal(result.PASEO_WEB_PLATFORM, 'web');
  assert.equal(result.NODE_AUTH_TOKEN, undefined);
  assert.equal(result.EXPO_PUBLIC_UNKNOWN, undefined);
  assert.equal(result.PATH, 'tools');
  assert.throws(
    () => webUiExportEnvironment({ EXPO_PUBLIC_SUPABASE_URL: 'http://unreviewed.invalid' }),
    /WEB_UI_PUBLIC_ACCOUNT_CONFIG_INVALID/,
  );
});

test('browser binding includes root builders and detects a compiled dependency changing during export', () => {
  const root = mkdtempSync(join(tmpdir(), 'amble-web-ui-inputs-'));
  const foundation = join(root, 'app');
  try {
    for (const [name, value] of [
      ['app/MODIFICATIONS.md', 'notices'],
      ['app/scripts/build-daemon-web-ui.mjs', 'builder'],
      ['app/scripts/daemon-web-ui-assets.mjs', 'binding'],
      ['scripts/build-file-reader-assets.mjs', 'root builder'],
    ]) {
      mkdirSync(join(root, dirname(name)), { recursive: true });
      writeFileSync(join(root, name), value);
    }
    execFileSync('git', ['init', '--quiet'], { cwd: root });
    execFileSync('git', ['add', 'app', 'scripts'], { cwd: root });
    const initial = webUiSourceDigest(foundation);
    writeFileSync(join(root, 'scripts/build-file-reader-assets.mjs'), 'changed root builder');
    assert.notEqual(webUiSourceDigest(foundation), initial);
    writeFileSync(join(foundation, '.env.production'), 'EXPO_PUBLIC_UNKNOWN=ignored');
    const source = webUiSourceDigest(foundation);
    writeFileSync(join(foundation, '.env.production'), 'EXPO_PUBLIC_UNKNOWN=also ignored');
    assert.equal(
      webUiSourceDigest(foundation),
      source,
      'dotenv is disabled in the effective export environment',
    );
    for (const name of [
      'protocol',
      'relay',
      'highlight',
      'client',
      'plugin',
      'expo-two-way-audio',
    ]) {
      const directory = join(
        foundation,
        'packages',
        name,
        name === 'expo-two-way-audio' ? 'build' : 'dist',
      );
      mkdirSync(directory, { recursive: true });
      writeFileSync(join(directory, 'index.js'), 'initial compiled bytes');
    }
    const compiled = webUiCompiledDigest(foundation);
    assert.doesNotThrow(() => assertWebUiInputsUnchanged(foundation, source, compiled));
    writeFileSync(
      join(foundation, 'packages/expo-two-way-audio/build/index.js'),
      'changed while Metro was running',
    );
    assert.throws(
      () => assertWebUiInputsUnchanged(foundation, source, compiled),
      /WEB_UI_INPUT_CHANGED_DURING_EXPORT/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('packaging rechecks actual Metro input bytes and keeps private paths outside the public receipt', () => {
  const root = mkdtempSync(join(tmpdir(), 'amble-web-ui-metro-'));
  try {
    const foundation = join(root, 'app');
    mkdirSync(foundation);
    const directory = join(root, 'metro');
    mkdirSync(directory);
    const file = join(root, 'installed-transformer.js');
    writeFileSync(file, 'reviewed installed tool');
    const digest = (value) => createHash('sha256').update(value).digest('hex');
    const request = {
      id: '12345678-1234-1234-1234-123456789abc',
      directory,
      toolFiles: [{ realPath: file, sha256: digest(readFileSync(file)) }],
      reviewFiles: [],
      requiredFiles: [],
    };
    const requestFile = join(directory, 'request.json');
    writeFileSync(requestFile, JSON.stringify(request));
    const requestSha256 = digest(readFileSync(requestFile));
    writeFileSync(
      join(directory, 'observation-test.json'),
      JSON.stringify({
        requestId: request.id,
        requestSha256,
        status: 'complete',
        platform: 'web',
        environment: 'client',
        modules: [],
        assetInputs: [],
        artifacts: [{ type: 'js', filename: 'entry.js', sha256: 'a'.repeat(64) }],
      }),
    );
    const inputBindingSha256 = recordWebUiMetroInputs(foundation, {
      request,
      requestFile,
      requestSha256,
    });
    assert.doesNotThrow(() => verifyWebUiMetroInputs(foundation, { inputBindingSha256 }));
    assert.equal(JSON.stringify({ inputBindingSha256 }).includes(root), false);
    writeFileSync(file, 'changed installed tool after export');
    assert.throws(
      () => verifyWebUiMetroInputs(foundation, { inputBindingSha256 }),
      /WEB_UI_OBSERVED_INPUT_CHANGED/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('npm renderer gate rejects absent, stale, changed or extra browser assets before packaging', () => {
  const root = mkdtempSync(join(tmpdir(), 'amble-npm-web-ui-'));
  const source = 'a'.repeat(64),
    compiled = 'b'.repeat(64);
  try {
    assert.throws(() => verifyWebUiBuild(root, source, compiled), /WEB_UI_BUILD_REQUIRED/);
    mkdirSync(join(root, 'web-ui'));
    writeFileSync(join(root, 'web-ui/index.html'), '<script src="/entry.js"></script>');
    writeFileSync(join(root, 'web-ui/entry.js'), 'console.log("current browser");');
    let qualified;
    const prepare = () => {
      qualified = ['index.html', 'entry.js'].map((path) => {
        const bytes = readFileSync(join(root, 'web-ui', path));
        writeFileSync(join(root, 'web-ui', path + '.gz'), gzipSync(bytes));
        writeFileSync(join(root, 'web-ui', path + '.br'), brotliCompressSync(bytes));
        return { path, sha256: createHash('sha256').update(bytes).digest('hex') };
      });
      return recordWebUiBuild(root, source, compiled, 'e'.repeat(64), qualified);
    };
    prepare();
    assert.equal(verifyWebUiBuild(root, source, compiled).files.length, 6);
    assert.throws(() => verifyWebUiBuild(root, 'c'.repeat(64), compiled), /WEB_UI_BUILD_STALE/);
    assert.throws(() => verifyWebUiBuild(root, source, 'd'.repeat(64)), /WEB_UI_BUILD_STALE/);
    writeFileSync(join(root, 'web-ui/entry.js'), 'console.log("changed browser");');
    assert.throws(() => verifyWebUiBuild(root, source, compiled), /WEB_UI_BUILD_BYTES_CHANGED/);
    prepare();
    writeFileSync(join(root, 'web-ui/unreviewed.js'), 'console.log("extra");');
    assert.throws(() => verifyWebUiBuild(root, source, compiled), /WEB_UI_BUILD_BYTES_CHANGED/);
    assert.throws(
      () => recordWebUiBuild(root, source, compiled, 'e'.repeat(64), qualified),
      /WEB_UI_FINALIZED_FILE_SET_CHANGED/,
    );
    writeFileSync(join(root, 'web-ui/index.html'), '<script src="/missing.js"></script>');
    assert.throws(
      () => recordWebUiBuild(root, source, compiled, 'e'.repeat(64), qualified),
      /WEB_UI_BROWSER_ENTRY_MISSING/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('actual-tree audit admits moderate findings and denies high, critical or incomplete reports', () => {
  const vulnerabilities = { info: 0, low: 0, moderate: 2, high: 0, critical: 0, total: 2 };
  assert.equal(auditPolicy({ metadata: { vulnerabilities } }).passed, true);
  for (const severity of ['high', 'critical'])
    assert.equal(
      auditPolicy({ metadata: { vulnerabilities: { ...vulnerabilities, [severity]: 1 } } }).passed,
      false,
    );
  for (const report of [
    {},
    { metadata: {} },
    { metadata: { vulnerabilities: { ...vulnerabilities, high: undefined } } },
    { metadata: { vulnerabilities: { ...vulnerabilities, high: -1 } } },
  ])
    assert.throws(() => auditPolicy(report), /incomplete/);
});

test('actual-tree audit binds installed versions and archive integrity instead of an app lock', () => {
  const companion = {
    library: 'server',
    name: packageName('server'),
    version: '0.11.0-beta.3',
    integrity: 'sha512-server',
  };
  const root = { location: '', name: packageName('cli'), version: '0.11.0-beta.3', link: false };
  const server = {
    location: 'node_modules/@getpaseo/server',
    name: companion.name,
    installName: '@getpaseo/server',
    version: companion.version,
    integrity: companion.integrity,
    resolved: 'https://registry.npmjs.org/server.tgz',
    link: false,
  };
  const zip = {
    location: 'node_modules/adm-zip',
    name: 'adm-zip',
    installName: 'adm-zip',
    version: '0.6.1',
    integrity: 'sha512-zip',
    resolved: 'https://registry.npmjs.org/zip.tgz',
    link: false,
  };
  const lock = {
    packages: Object.fromEntries([server, zip].map((entry) => [entry.location, { ...entry }])),
  };
  const manifest = { packageName: root.name, version: root.version, packages: [companion] };
  assert.equal(validateInstalledInventory([root, server, zip], lock, manifest).length, 3);
  for (const mutate of [
    (entries) => (entries[2].version = '0.5.18'),
    (entries) => (entries[1].integrity = 'sha512-changed'),
    (entries) => (entries[1].name = '@getpaseo/server'),
    (entries) => (entries[1].resolved = 'https://private.example/server.tgz'),
    (entries) => (entries[2].link = true),
    (entries) => (entries[0].version = 'wrong'),
    (entries) => entries.splice(1, 1),
    (entries) => entries.push({ ...zip, location: 'node_modules/unlocked' }),
  ]) {
    const entries = structuredClone([root, server, zip]);
    mutate(entries);
    assert.throws(() => validateInstalledInventory(entries, lock, manifest));
  }
});

test('npm dependencies preserve runtime import keys and exact Amble versions', () => {
  const versions = Object.fromEntries(
    publishLibraries.map((library) => [
      library,
      library === 'protocol' ? '0.9.7-beta.106' : '0.11.0-beta.3',
    ]),
  );
  const result = distributionManifest(
    {
      name: '@getpaseo/cli',
      version: versions.cli,
      scripts: { prepack: 'build' },
      devDependencies: { test: '*' },
      bin: { paseo: 'bin/paseo', 'amble-foundation': 'bin/paseo' },
      dependencies: {
        '@getpaseo/server': versions.server,
        '@getpaseo/protocol': versions.protocol,
        yaml: '^2.8.4',
      },
    },
    versions,
    'cli',
  );
  assert.equal(result.name, '@amblecode/cli');
  assert.equal(result.dependencies['@getpaseo/server'], 'npm:@amblecode/server@0.11.0-beta.3');
  assert.equal(
    result.dependencies['@getpaseo/protocol'],
    'npm:@amblecode/protocol@0.9.7-beta.106',
  );
  assert.equal(result.dependencies.yaml, '^2.8.4');
  assert.deepEqual(Object.keys(result.bin).sort(), [
    'amble-foundation',
    'lyre',
    'lyre-foundation',
    'paseo',
  ]);
  assert.equal(result.bin['lyre-foundation'], 'bin/paseo');
  assert.equal(result.scripts, undefined);
  assert.equal(result.devDependencies, undefined);
  assert.equal(result.bundleDependencies, undefined);
  assert.ok(result.files.includes('npm-shrinkwrap.json'));
});

test('the server plugin workspace link publishes as the exact Amble plugin package', () => {
  const versions = { server: '0.18.1', plugin: '0.18.1' };
  const server = (dependencies) =>
    distributionManifest({ name: '@getpaseo/server', dependencies }, versions, 'server');
  assert.equal(
    server({ '@getpaseo/plugin': 'file:../plugin' }).dependencies['@getpaseo/plugin'],
    'npm:@amblecode/plugin@0.18.1',
  );
  for (const dependencies of [
    { '@getpaseo/plugin': 'file:../other' },
    { '@getpaseo/plugin': '0.18.1' },
    { '@getpaseo/missing': 'file:../plugin' },
  ])
    assert.throws(() => server(dependencies), /Unmapped or mismatched/);
});

test('unknown or mismatched first-party dependencies and identities fail before publication', () => {
  const versions = { cli: '0.11.0-beta.3', protocol: '0.9.7-beta.106' };
  for (const dependencies of [
    { '@getpaseo/protocol': '0.9.7-beta.105' },
    { '@getpaseo/missing': '1.0.0' },
  ])
    assert.throws(
      () => distributionManifest({ name: '@getpaseo/cli', dependencies }, versions, 'cli'),
      /Unmapped or mismatched/,
    );
  assert.throws(
    () => distributionManifest({ name: '@getpaseo/private' }, versions, 'cli'),
    /identity/,
  );
  assert.deepEqual(
    publishLibraries.map(packageName),
    ['protocol', 'relay', 'highlight', 'client', 'plugin', 'document-readers', 'server', 'cli'].map(
      (name) => `@amblecode/${name}`,
    ),
  );
});

test('document readers use the same exact public package contract before server and CLI', () => {
  const libraries = [
    'protocol',
    'relay',
    'highlight',
    'client',
    'plugin',
    'document-readers',
    'server',
    'cli',
  ];
  const manifests = Object.fromEntries(
    libraries.map((library) => [
      library,
      JSON.parse(readFileSync(new URL(`../app/packages/${library}/package.json`, import.meta.url))),
    ]),
  );
  const versions = Object.fromEntries(
    libraries.map((library) => [library, manifests[library].version]),
  );
  assert.deepEqual(publishLibraries, libraries);
  const server = distributionManifest(manifests.server, versions, 'server');
  assert.equal(
    server.dependencies['@getpaseo/document-readers'],
    'npm:@amblecode/document-readers@0.1.0',
  );
  assert.equal(
    server.dependencies['@getpaseo/plugin'],
    `npm:@amblecode/plugin@${versions.plugin}`,
  );
  const plugin = distributionManifest(manifests.plugin, versions, 'plugin');
  assert.equal(plugin.name, '@amblecode/plugin');
  const lock = JSON.parse(readFileSync(new URL('../app/package-lock.json', import.meta.url)));
  assert.equal(
    lock.packages['packages/server'].dependencies['@getpaseo/document-readers'],
    versions['document-readers'],
  );
  const reader = distributionManifest(manifests['document-readers'], versions, 'document-readers');
  assert.equal(reader.name, '@amblecode/document-readers');
  assert.equal(reader.version, '0.1.0');
  assert.equal(reader.private, undefined);
  assert.equal(reader.scripts, undefined);
  assert.equal(reader.license, 'SEE LICENSE IN LICENSE');
  assert.equal(plugin.license, 'Apache-2.0');
  assert.deepEqual(reader.exports, manifests['document-readers'].exports);
  assert.deepEqual(reader.dependencies, manifests['document-readers'].dependencies);
  assert.ok(reader.files.includes('dist') && reader.files.includes('legal'));
  assert.ok(reader.files.includes('LICENSE') && reader.files.includes('NOTICE'));
  assert.ok(reader.files.includes('PASEO-LICENSE'));
  assert.deepEqual(reader.publishConfig, { access: 'public' });
  for (const dependency of ['*', '0.0.9', 'npm:@getpaseo/document-readers@0.1.0'])
    assert.throws(
      () =>
        distributionManifest(
          { ...manifests.server, dependencies: { '@getpaseo/document-readers': dependency } },
          versions,
          'server',
        ),
      /Unmapped or mismatched/,
    );
  assert.throws(
    () =>
      distributionManifest(
        { ...manifests.server, dependencies: { '@getpaseo/unreviewed': '0.1.0' } },
        versions,
        'server',
      ),
    /Unmapped or mismatched/,
  );
});

const workspaceOriginals = () =>
  Object.fromEntries(
    publishLibraries.map((library) => [
      library,
      JSON.parse(readFileSync(new URL(`../app/packages/${library}/package.json`, import.meta.url))),
    ]),
  );

test('a release version stamps every published identity and alias but keeps source pins', () => {
  const originals = workspaceOriginals();
  const unchanged = releaseVersions(originals);
  assert.deepEqual(unchanged.versions, unchanged.sourceVersions);
  assert.equal(unchanged.versions.server, originals.server.version);
  const { versions, sourceVersions } = releaseVersions(originals, '0.2.2');
  assert.deepEqual(new Set(Object.values(versions)), new Set(['0.2.2']));
  assert.equal(sourceVersions.server, originals.server.version);
  assert.equal(sourceVersions['document-readers'], originals['document-readers'].version);
  for (const library of publishLibraries) {
    const manifest = distributionManifest(originals[library], versions, library, sourceVersions);
    assert.equal(manifest.name, packageName(library));
    assert.equal(manifest.version, '0.2.2');
    for (const [name, value] of Object.entries(manifest.dependencies ?? {}))
      if (name.startsWith('@getpaseo/') || name.startsWith('@amblecode/'))
        assert.match(value, /^npm:@amblecode\/[a-z-]+@0\.2\.2$/, name);
  }
  const cli = distributionManifest(originals.cli, versions, 'cli', sourceVersions);
  assert.equal(cli.dependencies['@getpaseo/server'], 'npm:@amblecode/server@0.2.2');
  // First-party peers follow the published version the alias installs, so npm never looks
  // for the upstream @getpaseo package.
  const plugin = distributionManifest(originals.plugin, versions, 'plugin', sourceVersions);
  for (const name of Object.keys(originals.plugin.peerDependencies ?? {}))
    if (name.startsWith('@getpaseo/')) assert.equal(plugin.peerDependencies[name], '0.2.2', name);
  assert.equal(plugin.peerDependencies['@getpaseo/client'], '0.2.2');
  for (const peer of [{ '@getpaseo/client': '0.2.2' }, { '@getpaseo/unreviewed': '0.18.1' }])
    assert.throws(
      () =>
        distributionManifest(
          { ...originals.plugin, peerDependencies: peer },
          versions,
          'plugin',
          sourceVersions,
        ),
      /peer dependency/,
    );
  assert.equal(
    distributionManifest(originals.plugin, unchanged.versions, 'plugin').peerDependencies[
      '@getpaseo/client'
    ],
    originals.plugin.peerDependencies['@getpaseo/client'],
  );
  // Source pins are still checked against the workspace, not the release label.
  assert.throws(
    () =>
      distributionManifest(
        { ...originals.cli, dependencies: { '@getpaseo/server': '0.2.2' } },
        versions,
        'cli',
        sourceVersions,
      ),
    /Unmapped or mismatched/,
  );
  assert.throws(
    () => distributionManifest({ ...originals.cli, version: '0.2.2' }, versions, 'cli', sourceVersions),
    /package version/,
  );
  for (const release of ['0.2', 'v0.2.2', '0.2.2 ', 'latest', ''])
    assert.throws(() => releaseVersions(originals, release), /exact package version/);
  assert.equal(foundationVersion({ version: '0.2.2', foundationVersion: '0.18.1' }), '0.18.1');
  assert.equal(foundationVersion({ version: '0.18.1' }), '0.18.1');
});

test('a released daemon reports the release version but keeps the foundation for plugins', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'amble-release-version-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const packageRoot = join(root, 'server');
  const runtime = join(packageRoot, 'dist/server/server');
  mkdirSync(runtime, { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ type: 'module' }));
  const source = readFileSync(
    new URL('../app/packages/server/src/server/daemon-version.ts', import.meta.url),
    'utf8',
  );
  writeFileSync(join(runtime, 'daemon-version.js'), stripTypeScriptTypes(source));
  // The real package-version.js needs zod; this stand-in keeps its name-matching contract.
  writeFileSync(
    join(runtime, 'package-version.js'),
    `import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
export class PackageVersionResolutionError extends Error {}
export function resolveAmbleVersion() { return null; }
export function resolvePackageVersion({ moduleUrl, packageName }) {
  for (let dir = path.dirname(fileURLToPath(moduleUrl)); ; dir = path.dirname(dir)) {
    const file = path.join(dir, "package.json");
    if (existsSync(file)) {
      const json = JSON.parse(readFileSync(file, "utf8"));
      if (json.name === packageName) return json.version;
    }
    if (path.dirname(dir) === dir) throw new PackageVersionResolutionError("missing");
  }
}
`,
  );
  const changes = applyReleaseVersion(packageRoot, 'server', '0.18.1');
  assert.equal(changes.length, 2);
  assert.throws(() => applyReleaseVersion(packageRoot, 'server', '0.18.1'), /exactly once/);
  const url = pathToFileURL(join(runtime, 'daemon-version.js')).href;
  const versions = await import(url);
  assert.throws(() => versions.resolveDaemonFoundationVersion(url), versions.DaemonVersionResolutionError);
  writeFileSync(
    join(packageRoot, 'package.json'),
    JSON.stringify({ name: '@getpaseo/server', version: '0.2.2' }),
  );
  assert.equal(versions.resolveDaemonVersion(url, {}), '0.2.2');
  assert.equal(versions.resolveDaemonVersion(url, { LYRE_APP_VERSION: '0.2.2' }), '0.2.2');
  assert.equal(versions.resolveDaemonFoundationVersion(url), '0.18.1');
  // Self-update requires the global @amblecode/cli version to equal the daemon's reported version.
  const { versions: published } = releaseVersions(workspaceOriginals(), '0.2.2');
  assert.equal(published.cli, versions.resolveDaemonVersion(url, {}));
});

test('released CLI plugin commands keep the foundation runtime range', () => {
  const adaptations = releaseVersionAdaptations('0.18.1');
  // Every compiled server adaptation must still find its fragment exactly once in the source that
  // compiles to it, so a moved or rewritten file fails here instead of at packaging time.
  const sourceOf = (file) =>
    file.replace(/^dist\/server\/server\//, 'server/src/server/').replace(/\.js$/, '.ts');
  for (const [file, before] of [...adaptations.server, ...runtimeNamespaceAdaptations.server]) {
    const path = `../app/packages/${sourceOf(file)}`;
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.equal(source.split(before).length, 2, `${file} no longer matches ${before}`);
  }
  // The CLI is a minified bundle; its rewrites rely on these source shapes and on the build
  // defining the CLI version, which compiles to one function returning the literal.
  const cliSource = (name) =>
    readFileSync(new URL(`../app/packages/cli/${name}`, import.meta.url), 'utf8');
  assert.match(cliSource('scripts/build.mjs'), /__PASEO_CLI_VERSION__: JSON\.stringify\(pkg\.version\)/);
  assert.match(cliSource('src/version.ts'), /return __PASEO_CLI_VERSION__;/);
  assert.match(
    cliSource('src/commands/plugin/check.ts'),
    /checkPluginDirectory\(directory, resolveCliVersion\(\), \{\s*productVersion:/,
  );
  const scaffold = cliSource('src/commands/plugin/scaffold.ts');
  assert.equal(scaffold.split('"@amble/plugin": version,').length, 2);
  assert.equal(scaffold.split('amble: `>=${version}`').length, 2);
  assert.equal(adaptations.cli, undefined);
  assert.throws(() => releaseVersionAdaptations('0.18'), /exact package version/);
  assert.throws(() => cliBundleAdaptations('0.18.1', '0.2'), /exact package version/);
  assert.deepEqual(cliBundleAdaptations('0.18.1', '0.18.1').release, []);
});

test('only the server Artifacts feature passes the artifacts rule, at its installed layout', () => {
  const server = installedPackagePath('server');
  assert.equal(server, 'node_modules/@getpaseo/server/');
  const feature = 'dist/server/features/agent-session/artifacts/errors.js';
  assert.equal(forbiddenDistributionPath(feature, server), false);
  assert.equal(forbiddenDistributionPath(feature), true);
  for (const library of ['cli', 'client', 'plugin'])
    assert.equal(forbiddenDistributionPath(feature, installedPackagePath(library)), true, library);
  for (const name of [
    'dist/server/features/agent-session/artifacts/errors.ts',
    'dist/server/features/agent-session/artifacts/nested/errors.js',
    'dist/server/features/agent-session/artifacts/errors.js.map',
    'dist/server/features/other/artifacts/errors.js',
    'dist/server/features/agent-session/artifacts/.env',
    'dist/artifacts/errors.js',
    'dist/server/coverage/index.js',
    'conversations/x.json',
  ])
    assert.equal(forbiddenDistributionPath(name, server), true, name);
});

test('adm-zip resolution stays pinned to the reviewed release with or without the root override', () => {
  const sourceLock = () => ({
    packages: {
      'node_modules/onnxruntime-node': { version: '1.31.1', dependencies: { 'adm-zip': '^0.6.0' } },
      'node_modules/adm-zip': {
        version: '0.6.1',
        resolved: 'https://registry.npmjs.org/adm-zip/-/adm-zip-0.6.1.tgz',
      },
    },
  });
  const pinned = { 'onnxruntime-node@1.31.1': { 'adm-zip': '0.6.1' } };
  assert.deepEqual(qualifiedResolutionOverrides({ overrides: pinned }, { packages: {} }), pinned);
  assert.deepEqual(
    qualifiedResolutionOverrides({ overrides: { ws: '8.22.0' } }, sourceLock()),
    { ws: '8.22.0', ...pinned },
  );
  const actual = JSON.parse(readFileSync(new URL('../app/package-lock.json', import.meta.url)));
  const root = JSON.parse(readFileSync(new URL('../app/package.json', import.meta.url)));
  assert.equal(
    qualifiedResolutionOverrides(root, actual)['onnxruntime-node@1.31.1']['adm-zip'],
    '0.6.1',
  );
  for (const mutate of [
    (lock) => (lock.packages['node_modules/onnxruntime-node'].version = '1.31.2'),
    (lock) => (lock.packages['node_modules/onnxruntime-node'].dependencies['adm-zip'] = '^0.5.0'),
    (lock) => (lock.packages['node_modules/adm-zip'].version = '0.5.16'),
    (lock) => (lock.packages['node_modules/adm-zip'].resolved = 'https://example.test/adm-zip.tgz'),
    (lock) => delete lock.packages['node_modules/adm-zip'],
  ]) {
    const lock = sourceLock();
    mutate(lock);
    assert.throws(() => qualifiedResolutionOverrides({}, lock), /override is missing/);
  }
});

test('the published scope is @amblecode while source names and SDK import keys stay', () => {
  assert.equal(packageName('cli'), '@amblecode/cli');
  assert.equal(sourcePackageName('plugin'), '@amble/plugin');
  const [sdk] = cliBundleAdaptations('0.18.1').namespace;
  const scaffold = 'const s="0.2.2";return{"@amble/plugin":s,}'.replace(sdk.pattern, sdk.replace);
  assert.deepEqual(new Function(scaffold)(), { '@amble/plugin': 'npm:@amblecode/plugin@0.2.2' });
  const identity = adaptRuntimeNamespace(
    'return (manifest, expectedName, ambientName) => manifest.name === expectedName || manifest.name === ambientName;',
    ...runtimeNamespaceAdaptations.server[2].slice(1),
  );
  const matches = new Function(identity)();
  for (const key of ['@amble/plugin', '@getpaseo/plugin'])
    assert.equal(matches({ name: '@amblecode/plugin' }, key, '@types/x'), true, key);
  assert.equal(matches({ name: '@amble/plugin' }, '@amble/plugin', '@types/x'), false);
  const update = adaptRuntimeNamespace(
    'export const PASEO_CLI_PACKAGE = "@getpaseo/cli";',
    ...runtimeNamespaceAdaptations.server[3].slice(1),
  );
  assert.equal(update, 'export const PASEO_CLI_PACKAGE = "@amblecode/cli";');
});

test('candidate commands drop Amble, Lyre and Paseo variables and npm tokens', () => {
  const saved = { ...process.env };
  try {
    Object.assign(process.env, {
      LYRE_APP_VERSION: '9.9.9',
      LYRE_HOME: 'x',
      AMBLE_HOME: 'x',
      PASEO_HOME: 'x',
      NPM_TOKEN: 'x',
      KEEP_THIS: 'y',
    });
    const env = isolatedEnvironment();
    for (const key of ['LYRE_APP_VERSION', 'LYRE_HOME', 'AMBLE_HOME', 'PASEO_HOME', 'NPM_TOKEN'])
      assert.equal(env[key], undefined, key);
    assert.equal(env.KEEP_THIS, 'y');
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
});

test('compiled output retains executable bytes and SDK declarations, omitting implementation source', () => {
  const root = mkdtempSync(join(tmpdir(), 'amble-cli-distribution-'));
  const source = join(root, 'source'),
    target = join(root, 'target');
  mkdirSync(source);
  for (const [name, content] of [
    ['entry.js', 'export const result = 1;'],
    ['entry.js.map', '{}'],
    ['entry.d.ts', 'declare const result: number;'],
    ['entry.test.js', 'test()'],
    ['entry.ts', 'const result = 1'],
  ])
    writeFileSync(join(source, name), content);
  const inventory = copyDistributionTree(source, target);
  assert.equal(readFileSync(join(target, 'entry.js'), 'utf8'), 'export const result = 1;');
  assert.equal(lstatSync(join(target, 'entry.js')).mode, lstatSync(join(source, 'entry.js')).mode);
  assert.equal(inventory.length, 2);
  assert.equal(readFileSync(join(target, 'entry.d.ts'), 'utf8'), 'declare const result: number;');
  for (const name of ['entry.js.map', 'entry.ts', 'entry.test.js'])
    assert.equal(existsSync(join(target, name)), false);
});

test('private state and credential-bearing compiled files are denied without printing values', () => {
  for (const [name, contents, category] of [
    ['.env', 'TOKEN=private', /Forbidden/],
    ['entry.js', 'npm_' + 'a'.repeat(36), /npm token/],
    ['entry.js', 'github_pat_' + 'b'.repeat(40), /GitHub token/],
  ]) {
    const root = mkdtempSync(join(tmpdir(), 'amble-cli-distribution-denial-'));
    const source = join(root, name);
    writeFileSync(source, contents);
    assert.throws(
      () => copyDistributionTree(source, join(root, 'target', name)),
      (error) => {
        assert.match(error.message, category);
        assert.equal(error.message.includes(contents), false);
        return true;
      },
    );
  }
});

test('producer options reject duplicates and incomplete values', () => {
  assert.deepEqual(readArguments(['--output', 'candidate'], ['output']), { output: 'candidate' });
  for (const args of [['--output'], ['--wrong', 'value'], ['--output', 'a', '--output', 'b']])
    assert.throws(() => readArguments(args, ['output']));
});

test('distribution runtime resolves only matching public package identities and its beta update target', () => {
  const versionChange = runtimeNamespaceAdaptations.server[0];
  const source = `return function(packageJson, packageName) { if (${versionChange[1]}) return null; return packageJson.version; }`;
  const resolveVersion = new Function(adaptRuntimeNamespace(source, ...versionChange.slice(1)))();
  assert.equal(
    resolveVersion({ name: packageName('server'), version: '0.11.0-beta.3' }, '@getpaseo/server'),
    '0.11.0-beta.3',
  );
  for (const name of ['@getpaseo/server', packageName('cli'), 'unrelated', undefined])
    assert.equal(resolveVersion({ name, version: 'wrong' }, '@getpaseo/server'), null);
  assert.equal(resolveVersion({ name: 'external', version: '1.0.0' }, 'external'), '1.0.0');
  assert.equal(resolveVersion({ name: 'constructor', version: '1.0.0' }, 'constructor'), '1.0.0');
  const updateChange = runtimeNamespaceAdaptations.server.slice(-2);
  let updateSource = `${updateChange[0][1]} return ${updateChange[1][1]};`;
  for (const [, before, after] of updateChange)
    updateSource = adaptRuntimeNamespace(updateSource, before, after);
  assert.equal(
    new Function('distTag', updateSource.replace('export ', ''))('latest'),
    '@amblecode/cli@beta',
  );
  for (const input of ['', versionChange[1] + versionChange[1]])
    assert.throws(() => adaptRuntimeNamespace(input, ...versionChange.slice(1)), /exactly once/);
});

test('prepared stable and beta runtimes keep self-updates on their own release channel', (t) => {
  for (const tag of ['latest', 'beta']) {
    const stage = mkdtempSync(join(tmpdir(), 'amble-cli-channel-'));
    t.after(() => rmSync(stage, { recursive: true, force: true }));
    const sources = new Map();
    for (const [file, before] of runtimeNamespaceAdaptations.server) {
      sources.set(file, [...(sources.get(file) ?? []), before]);
    }
    for (const [file, parts] of sources) {
      const target = join(stage, file);
      mkdirSync(join(target, '..'), { recursive: true });
      writeFileSync(target, parts.join('\n'));
    }
    const updateFile = join(stage, runtimeNamespaceAdaptations.server.at(-1)[0]);
    const updateChanges = runtimeNamespaceAdaptations.server.slice(-2);
    writeFileSync(updateFile, `${updateChanges[0][1]}\nreturn ${updateChanges[1][1]};`);
    applyRuntimeNamespace(stage, 'server', tag);
    assert.equal(
      new Function('distTag', readFileSync(updateFile, 'utf8').replace('export ', ''))('latest'),
      `@amblecode/cli@${tag}`,
    );
  }
});

test('published CLI lock pins public archive integrity and denies stale or private resolutions', () => {
  const packages = [
    {
      library: 'server',
      name: packageName('server'),
      version: '0.11.0-beta.3',
      integrity: 'sha512-fixed',
    },
  ];
  const lock = {
    lockfileVersion: 3,
    packages: {
      '': { name: packageName('cli') },
      'node_modules/@getpaseo/server': {
        name: packages[0].name,
        version: packages[0].version,
        integrity: packages[0].integrity,
        resolved: 'http://127.0.0.1:1234/tarballs/server.tgz',
      },
      'node_modules/adm-zip': {
        version: '0.6.1',
        resolved: 'https://registry.npmjs.org/adm-zip/-/adm-zip-0.6.1.tgz',
      },
    },
  };
  const result = publicCliShrinkwrap(lock, packages);
  assert.equal(
    result.packages['node_modules/@getpaseo/server'].resolved,
    'https://registry.npmjs.org/@amblecode/server/-/server-0.11.0-beta.3.tgz',
  );
  for (const mutate of [
    (value) => (value.packages['node_modules/@getpaseo/server'].integrity = 'changed'),
    (value) => (value.packages['node_modules/adm-zip'].version = '0.5.16'),
    (value) =>
      (value.packages['node_modules/adm-zip'].resolved =
        'https://user:secret@example.com/private.tgz'),
    (value) => delete value.packages['node_modules/@getpaseo/server'],
  ]) {
    const changed = structuredClone(lock);
    mutate(changed);
    assert.throws(() => publicCliShrinkwrap(changed, packages));
  }
});

test('public shrinkwrap admits only the exact source-locked xlsx exception without rewriting it', () => {
  const xlsx = JSON.parse(readFileSync(new URL('../app/package-lock.json', import.meta.url)))
    .packages['node_modules/xlsx'];
  const lock = { lockfileVersion: 3, packages: { '': {}, 'node_modules/xlsx': xlsx } };
  assert.deepEqual(publicCliShrinkwrap(lock, []).packages['node_modules/xlsx'], xlsx);
  for (const change of [
    { version: '0.18.5' },
    { integrity: 'sha512-different' },
    { resolved: 'https://registry.npmjs.org/xlsx/-/xlsx-0.20.3.tgz' },
    { resolved: xlsx.resolved + '?cache=1' },
    { name: 'not-xlsx' },
  ]) {
    const changed = structuredClone(lock);
    Object.assign(changed.packages['node_modules/xlsx'], change);
    assert.throws(() => publicCliShrinkwrap(changed, []), /source-locked artifact/);
  }
});

test('installed audit rejects a matching poisoned lock and inventory, not just unequal pairs', () => {
  const xlsx = JSON.parse(readFileSync(new URL('../app/package-lock.json', import.meta.url)))
    .packages['node_modules/xlsx'];
  const root = { location: '', name: packageName('cli'), version: '0.11.2', link: false };
  const entry = {
    ...xlsx,
    location: 'node_modules/xlsx',
    name: 'xlsx',
    installName: 'xlsx',
    link: false,
  };
  const manifest = { packageName: root.name, version: root.version, packages: [] };
  const validate = (value) =>
    validateInstalledInventory(
      [root, value],
      { packages: { [value.location]: { ...value } } },
      manifest,
    );
  assert.equal(validate(entry).length, 2);
  for (const change of [
    { integrity: 'sha512-different' },
    { version: '0.18.5' },
    { resolved: 'https://registry.npmjs.org/xlsx/-/xlsx-0.20.3.tgz' },
    { resolved: xlsx.resolved + '#fragment' },
    { location: 'node_modules/renamed', installName: 'renamed' },
    { name: 'other' },
  ])
    assert.throws(() => validate({ ...entry, ...change }), /source-locked artifact/);
  assert.throws(() =>
    validate({
      ...entry,
      location: 'node_modules/other',
      name: 'other',
      installName: 'other',
      resolved: 'https://elsewhere.invalid/other.tgz',
    }),
  );
  assert.throws(() =>
    validateInstalledInventory(
      [root],
      { packages: { 'node_modules/xlsx': { ...entry, integrity: 'sha512-different' } } },
      manifest,
    ),
  );
});

test('producer rejects a changed source xlsx pin before dependency resolution or stage mutation', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'amble-cli-source-pin-'));
  try {
    const foundation = join(directory, 'app');
    const stage = join(directory, 'stage');
    mkdirSync(join(foundation, 'packages/document-readers'), { recursive: true });
    mkdirSync(stage);
    const actualLock = JSON.parse(
      readFileSync(new URL('../app/package-lock.json', import.meta.url)),
    );
    const sourceLock = {
      lockfileVersion: actualLock.lockfileVersion,
      packages: {
        'node_modules/xlsx': actualLock.packages['node_modules/xlsx'],
        'packages/document-readers': actualLock.packages['packages/document-readers'],
      },
    };
    const readers = JSON.parse(
      readFileSync(new URL('../app/packages/document-readers/package.json', import.meta.url)),
    );
    sourceLock.packages['node_modules/xlsx'].integrity = 'sha512-different';
    writeFileSync(join(foundation, 'package-lock.json'), JSON.stringify(sourceLock));
    writeFileSync(
      join(foundation, 'packages/document-readers/package.json'),
      JSON.stringify(readers),
    );
    const original = '{"name":"@amblecode/cli"}\n';
    writeFileSync(join(stage, 'package.json'), original);
    const output = join(directory, 'not-created');
    await assert.rejects(
      prepareCliShrinkwrap(stage, [], output, foundation),
      /source-locked artifact/,
    );
    assert.equal(readFileSync(join(stage, 'package.json'), 'utf8'), original);
    assert.equal(existsSync(output), false);
    assert.equal(existsSync(join(stage, 'npm-shrinkwrap.json')), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

for (const [version, tag] of [
  ['0.11.0-beta.3', 'beta'],
  ['0.11.2', 'latest'],
])
  test(`preview registry advertises the ${tag} CLI shrinkwrap and denies upstream fallback`, async () => {
    const item = {
      name: packageName('cli'),
      version,
      manifest: { name: packageName('cli'), version },
      filename: 'cli.tgz',
      integrity: 'sha512-fixed',
      files: [{ path: 'npm-shrinkwrap.json' }],
    };
    const registry = await previewCliRegistry({ packages: [item] }, tmpdir());
    try {
      const response = await fetch(new URL(encodeURIComponent(item.name), registry.url));
      const metadata = await response.json();
      assert.deepEqual(metadata['dist-tags'], { [tag]: version });
      assert.equal(metadata.versions[item.version]._hasShrinkwrap, true);
      assert.equal(metadata.versions[item.version].dist.integrity, item.integrity);
      assert.equal(
        (
          await fetch(new URL(encodeURIComponent('@getpaseo/server'), registry.url), {
            redirect: 'manual',
          })
        ).status,
        404,
      );
    } finally {
      await new Promise((done) => registry.server.close(done));
    }
  });

test('installed smoke reaches the executable in Windows and Unix global npm layouts', () => {
  const prefix = mkdtempSync(join(tmpdir(), 'amble-cli-global-layout-'));
  for (const [directory, marker] of [
    ['node_modules/@amblecode/cli', 'windows-global-cli'],
    ['lib/node_modules/@amblecode/cli', 'unix-global-cli'],
  ]) {
    const bin = join(prefix, directory, 'bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, 'paseo'), `console.log('${marker}');`);
  }
  for (const [platform, marker] of [
    ['win32', 'windows-global-cli'],
    ['linux', 'unix-global-cli'],
    ['darwin', 'unix-global-cli'],
  ]) {
    const result = spawnSync(
      process.execPath,
      [join(installedCliDirectory(prefix, platform), 'bin/paseo')],
      { encoding: 'utf8', timeout: 10000, windowsHide: true },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), marker);
  }
});

async function rawRegistryRequest(registry, target) {
  const { request } = await import('node:http');
  return new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port: registry.server.address().port, path: target },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (text) => (body += text));
        res.on('end', () =>
          resolve({ status: res.statusCode, location: res.headers.location, body }),
        );
      },
    );
    req.setTimeout(5000, () => req.destroy(new Error('Registry request timed out')));
    req.on('error', reject);
    req.end();
  });
}

test('registry admits scoped metadata and query-preserving fixed npm fallback only', async () => {
  const item = {
    name: '@amblecode/client',
    version: '1.2.3',
    manifest: { name: '@amblecode/client', version: '1.2.3' },
    filename: 'client.tgz',
    integrity: 'sha512-fixed',
    shasum: 'fixed',
  };
  const directory = mkdtempSync(join(tmpdir(), 'amble-registry-security-'));
  writeFileSync(join(directory, item.filename), 'owned archive');
  const registry = await previewCliRegistry({ packages: [item] }, directory);
  try {
    const metadata = await rawRegistryRequest(registry, '/@amblecode%2fclient?write=true');
    assert.equal(metadata.status, 200);
    assert.equal(JSON.parse(metadata.body).versions['1.2.3'].dist.integrity, item.integrity);
    for (const target of [
      '/tarballs/client.tgz?cache=1',
      '/@amblecode/client/-/client-1.2.3.tgz',
    ]) {
      const result = await rawRegistryRequest(registry, target);
      assert.equal(result.status, 200);
      assert.equal(result.body, 'owned archive');
    }
    for (const target of [
      '/@third%2fscope?text=a%20b&x=%40scope%2Fpkg',
      '/is-number?version=7.0.0',
    ]) {
      const result = await rawRegistryRequest(registry, target);
      assert.equal(result.status, 302);
      const url = new URL(result.location);
      assert.equal(url.origin, 'https://registry.npmjs.org');
      assert.equal(result.location, 'https://registry.npmjs.org' + target);
    }
    for (const target of [
      '/@getpaseo%2fserver?write=true',
      '/@amblecode%2funowned',
      '/tarballs/not-owned.tgz',
    ]) {
      const result = await rawRegistryRequest(registry, target);
      assert.equal(result.status, 404);
      assert.equal(result.location, undefined);
    }
  } finally {
    await new Promise((done) => registry.server.close(done));
  }
});

test('registry rejects raw authority, malformed escapes and encoded controls without callback failure', async () => {
  const registry = await previewCliRegistry({ packages: [] }, tmpdir());
  try {
    for (const target of [
      'http://user:nonsecret@example.invalid/pkg',
      'https://example.invalid/pkg',
      '//example.invalid/pkg',
      '/%2f%2fevil.invalid/pkg',
      '/x%5cpath',
      String.raw`/x\path`,
      '/%ZZ',
      '/%E0%A4%A',
      '/pkg?q=%ZZ',
      '/pkg?q=%0A',
      '/pkg%00',
      '/pkg%7f',
      '/pkg#fragment',
    ]) {
      const result = await rawRegistryRequest(registry, target);
      assert.equal(result.status, 400, target);
      assert.equal(result.location, undefined, target);
      assert.equal(result.body.includes(target), false, 'denial must not echo raw private target');
    }
    const healthy = await rawRegistryRequest(registry, '/is-number?q=ordinary');
    assert.equal(healthy.status, 302);
    assert.equal(new URL(healthy.location).origin, 'https://registry.npmjs.org');
    assert.deepEqual(registry.requests, ['is-number']);
  } finally {
    await new Promise((done) => registry.server.close(done));
  }
});

test('native command argv preserves shell metacharacters as data without execution', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'lyre argv & literal-'));
  const script = join(directory, 'echo & literal.mjs');
  const marker = join(directory, 'must-not-exist');
  writeFileSync(
    script,
    'console.log(JSON.stringify({args:process.argv.slice(2),value:(process.env.AMBLE_ARG_TEST ?? process.env.LYRE_ARG_TEST)}));',
  );
  const args = [
    '& echo injected > ' + JSON.stringify(marker),
    '| echo injected',
    '; echo injected',
    '$(echo injected)',
    '%PATH%',
    '!PATH!',
    'a"b',
    'scoped@pkg?version=1',
  ];
  const result = await runCommand(process.execPath, [script, ...args], {
    cwd: directory,
    env: { ...process.env, AMBLE_ARG_TEST: '& literal' },
    timeout: 10000,
  });
  assert.equal(result.exitCode, 0, result.stderr);
  assert.equal(result.timedOut, false);
  assert.deepEqual(JSON.parse(result.stdout), { args, value: '& literal' });
  assert.equal(existsSync(marker), false);
});

test('HTTP parser and registry deny raw control targets without leaking Location', async () => {
  const { createConnection } = await import('node:net');
  const registry = await previewCliRegistry({ packages: [] }, tmpdir());
  try {
    for (const code of [0, 9, 13, 31, 127]) {
      const data = await new Promise((resolve, reject) => {
        let response = '';
        const socket = createConnection(
          { host: '127.0.0.1', port: registry.server.address().port },
          () => {
            socket.write(
              'GET /pkg' +
                String.fromCharCode(code) +
                'bad HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n',
            );
          },
        );
        socket.setEncoding('utf8');
        socket.setTimeout(3000, () => socket.destroy(new Error('Raw request timeout')));
        socket.on('data', (chunk) => (response += chunk));
        socket.on('end', () => resolve(response));
        socket.on('error', reject);
      });
      assert.match(data, /^HTTP\/1\.1 400 /);
      assert.doesNotMatch(data, /\r\nlocation:/i);
    }
    assert.deepEqual(registry.requests, []);
    assert.equal((await rawRegistryRequest(registry, '/is-number')).status, 302);
  } finally {
    await new Promise((done) => registry.server.close(done));
  }
});

test('the bundled CLI reports the release version and its plugin commands keep the foundation runtime', () => {
  const stage = mkdtempSync(join(tmpdir(), 'amble-cli-bundle-'));
  try {
    mkdirSync(join(stage, 'dist', 'chunks'), { recursive: true });
    // Shapes taken from the esbuild-minified 0.2.3 CLI bundle; minified names are arbitrary.
    const versionChunk = 'function i(){return"0.18.1"}export{i as a};';
    const plugin = [
      'import{a as p}from"./chunk-version.js";',
      'async function c(e,t){return await j(e,p(),{productVersion:t?.ambleVersion})}',
      'function f(){const s=p();return{dev:{devDependencies:{"@amble/plugin":s,"x":"1"}},',
      'manifest:{requirements:{amble:`>=${s}`}}}}',
    ].join('');
    writeFileSync(join(stage, 'dist', 'index.js'), 'import "./chunks/plugin.js";\n');
    writeFileSync(join(stage, 'dist', 'chunks', 'chunk-version.js'), versionChunk);
    writeFileSync(join(stage, 'dist', 'chunks', 'plugin.js'), plugin);
    const namespace = applyRuntimeNamespace(stage, 'cli', 'latest');
    assert.deepEqual(namespace.map((change) => change.path), ['dist/chunks/plugin.js']);
    const release = applyReleaseVersion(stage, 'cli', '0.18.1', '0.2.3');
    assert.deepEqual(
      release.map((change) => change.path),
      ['dist/chunks/chunk-version.js', 'dist/chunks/plugin.js', 'dist/chunks/plugin.js'],
    );
    const version = readFileSync(join(stage, 'dist', 'chunks', 'chunk-version.js'), 'utf8');
    assert.equal(version, 'function i(){return"0.2.3"}export{i as a};');
    const output = readFileSync(join(stage, 'dist', 'chunks', 'plugin.js'), 'utf8');
    assert.match(output, /await j\(e,"0\.18\.1",\{productVersion:/);
    assert.match(output, /"@amble\/plugin":`npm:@amblecode\/plugin@\$\{s\}`,/);
    assert.match(output, /requirements:\{amble:">=0\.18\.1"\}/);
    // Run the rewritten scaffold: the SDK alias follows the release version, the range the foundation.
    const run = new Function(
      'p',
      output.replace(/^import[^;]*;/, '').replace('async function c', 'async function _c') +
        ';return f();',
    );
    assert.deepEqual(run(() => '0.2.3'), {
      dev: { devDependencies: { '@amble/plugin': 'npm:@amblecode/plugin@0.2.3', x: '1' } },
      manifest: { requirements: { amble: '>=0.18.1' } },
    });
    // A second run finds nothing left to rewrite and stops; so would a duplicate.
    assert.throws(() => applyReleaseVersion(stage, 'cli', '0.18.1', '0.2.3'), /matches 0 times/);
    writeFileSync(join(stage, 'dist', 'chunks', 'twin.js'), '"@amble/plugin":t,"@amble/plugin":u,');
    assert.throws(() => applyRuntimeNamespace(stage, 'cli', 'latest'), /matches 2 times/);
    assert.throws(() => applyReleaseVersion(stage, 'cli', '0.18.1'), /needs the release version/);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
});

// The packaging script itself runs only at release, so nothing else here loads it.
test('the CLI packaging script parses', () => {
  const script = fileURLToPath(new URL('./package-foundation-cli.mjs', import.meta.url));
  execFileSync(process.execPath, ['--check', script]);
});
