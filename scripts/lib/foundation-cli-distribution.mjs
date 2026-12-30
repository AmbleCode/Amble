import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  chmodSync,
  realpathSync,
} from 'node:fs';
import { dirname, join, relative, isAbsolute } from 'node:path';
import { forbiddenPackagePath, sensitiveTextKinds } from '../check-desktop-package.mjs';

export const publishLibraries = [
  'protocol',
  'relay',
  'highlight',
  'client',
  'plugin',
  'document-readers',
  'server',
  'cli',
];
// Owner decision 2026-11-28: Amble publishes under @amblecode (the npm account owns that scope,
// not the `amble` organization). Source package names and import keys are unchanged.
export const npmScope = '@amblecode';
export const packageName = (library) => `${npmScope}/${library}`;
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function npmDistributionTag(version) {
  if (
    typeof version !== 'string' ||
    !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/.test(version)
  )
    throw new Error('Expected an exact package version');
  return version.includes('-') ? 'beta' : 'latest';
}

// Imports retain upstream keys through npm aliases. Package identity checks and
// self-update targets must instead follow the public distribution namespace.
export const runtimeNamespaceAdaptations = {
  server: [
    [
      'dist/server/server/package-version.js',
      'packageJson.name !== packageName',
      'packageJson.name !== (ambleNpmPackageNames[packageName] ?? packageName)',
    ],
    [
      'dist/server/server/session/daemon/install-origin.js',
      'packageJson.name === packageName',
      'packageJson.name === (ambleNpmPackageNames[packageName] ?? packageName)',
    ],
    [
      'dist/server/server/plugins/compiler-build.js',
      'manifest.name === expectedName || manifest.name === ambientName',
      'manifest.name === (ambleNpmPackageNames[expectedName] ?? expectedName) || manifest.name === ambientName',
    ],
    [
      'dist/server/server/session/daemon/npm-global-cli.js',
      'export const PASEO_CLI_PACKAGE = "@getpaseo/cli";',
      `export const PASEO_CLI_PACKAGE = "${packageName('cli')}";`,
    ],
    [
      'dist/server/server/session/daemon/npm-global-cli.js',
      '`${PASEO_CLI_PACKAGE}@${distTag}`',
      '`${PASEO_CLI_PACKAGE}@beta`',
    ],
  ],
};

// A release version (for example 0.2.2) is the published npm identity of every package and the
// version the standalone daemon reports, as the desktop host reports its app version. Plugin
// requirements (`requirements.amble`/`paseo`) still describe the foundation runtime, so the
// compiled readers that compare plugin ranges keep the source version.
export function releaseVersions(originals, releaseVersion) {
  const sourceVersions = Object.fromEntries(
    publishLibraries.map((library) => [library, originals[library]?.version]),
  );
  for (const version of Object.values(sourceVersions)) npmDistributionTag(version);
  if (releaseVersion === undefined) return { versions: sourceVersions, sourceVersions };
  npmDistributionTag(releaseVersion);
  const versions = Object.fromEntries(publishLibraries.map((library) => [library, releaseVersion]));
  return { versions, sourceVersions };
}

export function releaseVersionAdaptations(foundationVersion) {
  npmDistributionTag(foundationVersion);
  const literal = JSON.stringify(foundationVersion);
  return {
    server: [
      [
        'dist/server/server/daemon-version.js',
        'return resolveDaemonFoundationVersion(moduleUrl);',
        'return resolvePublishedDaemonVersion(moduleUrl);',
      ],
      [
        'dist/server/server/daemon-version.js',
        'export function resolveDaemonFoundationVersion(',
        `export function resolveDaemonFoundationVersion(moduleUrl) {\n    resolvePublishedDaemonVersion(moduleUrl);\n    return ${literal};\n}\nfunction resolvePublishedDaemonVersion(`,
      ],
    ],
  };
}

// The CLI is one minified esbuild bundle (dist/index.js and chunks/), so its rewrites match the
// compiled shapes with any minified names. Each must match exactly once across every compiled
// file, or packaging stops. The CLI's version comes from the build's __PASEO_CLI_VERSION__ define
// (the foundation version), which compiles to one function returning that literal.
const ident = '[A-Za-z_$][\\w$]*';
export function cliBundleAdaptations(foundationVersion, releaseVersion) {
  npmDistributionTag(foundationVersion);
  const quote = (value) => value.replaceAll('.', '\\.');
  // `plugin init` keeps the SDK import key `@amble/plugin` and installs it from the published scope.
  const namespace = [
    {
      label: 'plugin scaffold SDK dependency',
      pattern: new RegExp(`"@amble/plugin":(${ident}),`),
      replace: (_match, version) =>
        `"@amble/plugin":\`npm:${packageName('plugin')}@\${${version}}\`,`,
    },
  ];
  if (releaseVersion === undefined || releaseVersion === foundationVersion) return { namespace, release: [] };
  npmDistributionTag(releaseVersion);
  const literal = JSON.stringify(foundationVersion);
  const release = [
    {
      // `lyre --version` and the published identity report the release version.
      label: 'CLI version',
      pattern: new RegExp(`function (${ident})\\(\\)\\{return"${quote(foundationVersion)}"\\}`),
      replace: (_match, name) => `function ${name}(){return${JSON.stringify(releaseVersion)}}`,
    },
    {
      // `plugin check` judges a plugin against the foundation runtime it will load in.
      label: 'plugin check runtime',
      pattern: new RegExp(`\\((${ident}),${ident}\\(\\),\\{productVersion:`),
      replace: (_match, directory) => `(${directory},${literal},{productVersion:`,
    },
    {
      // `plugin init` requires the foundation runtime, not the release number.
      label: 'plugin scaffold runtime range',
      pattern: new RegExp(`requirements:\\{amble:\`>=\\$\\{${ident}\\}\``),
      replace: () => `requirements:{amble:${JSON.stringify(`>=${foundationVersion}`)}`,
    },
  ];
  return { namespace, release };
}

function compiledFiles(stage) {
  const root = join(stage, 'dist');
  if (!existsSync(root)) throw new Error(`${root} does not exist`);
  return readdirSync(root, { recursive: true })
    .map((entry) => `dist/${String(entry).replaceAll('\\', '/')}`)
    .filter((name) => name.endsWith('.js') && lstatSync(join(stage, name)).isFile());
}

export function applyBundleAdaptations(stage, adaptations) {
  const files = compiledFiles(stage);
  const changes = [];
  for (const { label, pattern, replace } of adaptations) {
    const global = new RegExp(pattern.source, 'g');
    const hits = files.flatMap((name) => {
      const count = [...readFileSync(join(stage, name), 'utf8').matchAll(global)].length;
      return Array.from({ length: count }, () => name);
    });
    if (hits.length !== 1)
      throw new Error(`Bundled adaptation "${label}" matches ${hits.length} times (expected exactly one)`);
    const filename = join(stage, hits[0]);
    const input = readFileSync(filename, 'utf8');
    const output = input.replace(pattern, replace);
    writeFileSync(filename, output);
    changes.push({ path: hits[0], label, inputSha256: sha256(input), outputSha256: sha256(output) });
  }
  return changes;
}

// The compiled file an adaptation edits. A package that keeps its source layout has the named file
// (the server). A bundled package (the CLI, since the 2026-11-29 upstream intake builds one
// dist/index.js with chunks) has no such file, so the one compiled .js file under dist/ that
// contains the expected text is used instead. No match, or more than one, stops the release.
export function locateAdaptationTarget(stage, name, before) {
  if (existsSync(join(stage, name))) return name;
  const root = join(stage, 'dist');
  if (!existsSync(root))
    throw new Error(`Compiled adaptation target ${name} is missing and ${root} does not exist`);
  const matches = [];
  for (const entry of readdirSync(root, { recursive: true })) {
    const relativeName = String(entry).replaceAll('\\', '/');
    if (!relativeName.endsWith('.js')) continue;
    const full = join(root, relativeName);
    if (!lstatSync(full).isFile()) continue;
    if (readFileSync(full, 'utf8').includes(before)) matches.push(`dist/${relativeName}`);
  }
  if (matches.length !== 1)
    throw new Error(
      `Compiled adaptation target for ${name} matches ${matches.length} bundled files (expected exactly one)`,
    );
  return matches[0];
}

export function applyReleaseVersion(stage, library, foundationVersion, releaseVersion) {
  if (library === 'cli') {
    if (releaseVersion === undefined) throw new Error('The CLI release rewrite needs the release version');
    return applyBundleAdaptations(stage, cliBundleAdaptations(foundationVersion, releaseVersion).release);
  }
  const changes = [];
  for (const [name, before, after] of releaseVersionAdaptations(foundationVersion)[library] ?? []) {
    const target = locateAdaptationTarget(stage, name, before);
    const filename = join(stage, target);
    const input = readFileSync(filename, 'utf8');
    const output = adaptRuntimeNamespace(input, before, after);
    writeFileSync(filename, output);
    changes.push({
      path: target,
      inputSha256: sha256(input),
      outputSha256: sha256(output),
      before,
      after,
    });
  }
  return changes;
}

export function adaptRuntimeNamespace(source, before, after) {
  if (source.split(before).length !== 2)
    throw new Error('Compiled namespace adaptation no longer matches exactly once');
  let result = source.replace(before, after);
  if (
    after.includes('ambleNpmPackageNames') &&
    !result.startsWith('const ambleNpmPackageNames =')
  ) {
    const names = Object.fromEntries(
      publishLibraries.flatMap((library) => [
        [`@getpaseo/${library}`, packageName(library)],
        [sourcePackageName(library), packageName(library)],
      ]),
    );
    result =
      `const ambleNpmPackageNames = Object.freeze(Object.assign(Object.create(null), ${JSON.stringify(names)}));\n` +
      result;
  }
  return result;
}

export function applyRuntimeNamespace(stage, library, tag = 'beta') {
  if (!['beta', 'latest'].includes(tag)) throw new Error('Unexpected npm distribution channel');
  if (library === 'cli')
    return applyBundleAdaptations(stage, cliBundleAdaptations('0.0.0').namespace);
  const changes = [];
  for (const [name, before, after] of runtimeNamespaceAdaptations[library] ?? []) {
    const replacement =
      after === '`${PASEO_CLI_PACKAGE}@beta`' ? '`${PASEO_CLI_PACKAGE}@' + tag + '`' : after;
    const target = locateAdaptationTarget(stage, name, before);
    const filename = join(stage, target);
    const input = readFileSync(filename, 'utf8');
    const output = adaptRuntimeNamespace(input, before, replacement);
    writeFileSync(filename, output);
    changes.push({
      path: target,
      inputSha256: sha256(input),
      outputSha256: sha256(output),
      before,
      after: replacement,
    });
  }
  return changes;
}

export function readArguments(args, allowed) {
  const result = {};
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index]?.replace(/^--/, '');
    if (!args[index]?.startsWith('--') || !allowed.includes(key) || !args[index + 1])
      throw new Error('Unknown option or missing option value');
    if (key in result) throw new Error('Duplicate option');
    result[key] = args[index + 1];
  }
  return result;
}

// The developer kit (plugin SDK, protocol, client, relay) stays Apache-2.0; see NOTICE.
const APACHE_LIBRARIES = new Set(['plugin', 'protocol', 'client', 'relay']);

export function distributionLicense(library) {
  return APACHE_LIBRARIES.has(library) ? 'Apache-2.0' : 'SEE LICENSE IN LICENSE';
}

export function sourcePackageName(library) {
  return library === 'plugin' ? '@amble/plugin' : `@getpaseo/${library}`;
}

export function distributionManifest(original, versions, library, sourceVersions = versions) {
  if (original.name !== sourcePackageName(library) || !versions[library])
    throw new Error('Unexpected first-party package identity');
  if (original.version !== undefined && original.version !== sourceVersions[library])
    throw new Error('Unexpected first-party package version');
  const manifest = structuredClone(original);
  manifest.name = packageName(library);
  manifest.version = versions[library];
  delete manifest.scripts;
  delete manifest.devDependencies;
  delete manifest.bundleDependencies;
  delete manifest.bundledDependencies;
  delete manifest.private;
  manifest.license = distributionLicense(library);
  manifest.homepage = 'https://www.amblecode.com';
  manifest.repository = { type: 'git', url: 'git+https://github.com/AmbleCode/Amble.git' };
  manifest.bugs = { url: 'https://github.com/AmbleCode/Amble/issues' };
  manifest.publishConfig = { access: 'public' };
  manifest.files = ['dist', 'bin', 'legal', 'LICENSE', 'NOTICE', 'PASEO-LICENSE', 'README.md'];
  const sourceNames = new Map(publishLibraries.map((name) => [sourcePackageName(name), name]));
  for (const [name, version] of Object.entries(manifest.dependencies ?? {})) {
    // The server imports the plugin SDK under its upstream key, linked to that workspace.
    const linked = name === '@getpaseo/plugin' && version === 'file:../plugin';
    const dependency = linked ? 'plugin' : sourceNames.get(name);
    if (!dependency) {
      if (name.startsWith('@getpaseo/') || name.startsWith('@lyre/'))
        throw new Error(`Unmapped or mismatched first-party dependency: ${name}`);
      continue;
    }
    if (!versions[dependency] || (!linked && version !== sourceVersions[dependency]))
      throw new Error(`Unmapped or mismatched first-party dependency: ${name}`);
    manifest.dependencies[name] = `npm:${packageName(dependency)}@${versions[dependency]}`;
  }
  // A first-party peer is satisfied by the npm: alias installed under its upstream key, which
  // carries the published version, so the range follows the published version too.
  for (const [name, version] of Object.entries(manifest.peerDependencies ?? {})) {
    if (!name.startsWith('@getpaseo/') && !name.startsWith('@lyre/') && !name.startsWith('@amble/'))
      continue;
    const dependency = sourceNames.get(name);
    if (!dependency || !versions[dependency] || version !== sourceVersions[dependency])
      throw new Error(`Unmapped or mismatched first-party peer dependency: ${name}`);
    manifest.peerDependencies[name] = versions[dependency];
  }
  if (library === 'cli') {
    manifest.files.push('npm-shrinkwrap.json');
    // `lyre-foundation` is shipped here, not in the Paseo-owned cli/package.json, so installs
    // from earlier releases keep their script and shell-completion alias after reinstalling.
    manifest.bin = { lyre: 'bin/paseo', 'lyre-foundation': 'bin/paseo', ...manifest.bin };
    manifest.engines = { node: '>=22.12.0' };
  }
  if (manifest.peerDependencies) {
    manifest.peerDependenciesMeta ??= {};
    for (const peer of ['react', 'react-native']) {
      if (manifest.peerDependencies[peer]) manifest.peerDependenciesMeta[peer] = { optional: true };
    }
  }
  return manifest;
}

// Where npm installs a staged package beneath the CLI: the dependency key, which keeps the
// upstream name through the npm: alias. The shared path rules (including their exemption for
// the server's own Artifacts feature) are written for that installed layout.
export const installedPackagePath = (library) => `node_modules/${sourcePackageName(library)}/`;

export function forbiddenDistributionPath(name, installedAs = '') {
  if (forbiddenPackagePath(name.replaceAll('\\', '/'))) {
    // Both layouts are checked. Only a file the installed-layout rules admit (the server's
    // Artifacts feature) may pass the `artifacts` segment rule at the staged root, and every
    // other root rule still applies to it.
    if (!installedAs || forbiddenPackagePath(installedAs + name)) return true;
    return forbiddenPackagePath(name.replace('/artifacts/', '/artifacts-feature/'));
  }
  return Boolean(installedAs) && forbiddenPackagePath(installedAs + name);
}

function inspectFile(name, bytes, installedAs = '') {
  // npm runtime SDK exports require generated declarations. Desktop payloads do
  // not need them; retain the shared denial rules for every other artifact type.
  const declaration = /^dist\/.*\.d\.ts$/.test(name);
  if (forbiddenDistributionPath(name, installedAs) && !declaration)
    throw new Error(`Forbidden distribution path: ${name}`);
  if (!/\.(?:[cm]?js|json|md|txt|ya?ml|xml|html|css|cmd|sh|ts)$/i.test(name)) return;
  if (bytes.length > 32 * 1024 ** 2) throw new Error(`Text audit size exceeded: ${name}`);
  const text = bytes.toString('utf8');
  const kinds = sensitiveTextKinds(text);
  if (/\bnpm_[A-Za-z0-9]{30,}\b/.test(text)) kinds.push('npm token');
  if (kinds.length) throw new Error(`Distribution privacy check: ${name}: ${kinds.join(', ')}`);
}

export function copyDistributionTree(source, destination, inventory = [], root, installedAs = '') {
  const stat = lstatSync(source);
  root ??= stat.isDirectory() ? destination : dirname(destination);
  if (stat.isSymbolicLink()) throw new Error('Distribution input must not be a symlink');
  if (stat.isDirectory()) {
    mkdirSync(destination, { recursive: true });
    for (const name of readdirSync(source))
      copyDistributionTree(
        join(source, name),
        join(destination, name),
        inventory,
        root,
        installedAs,
      );
    return inventory;
  }
  if (!stat.isFile()) throw new Error('Distribution input must be an ordinary file');
  const name = relative(root, destination).replaceAll('\\', '/');
  if (isAbsolute(name) || name.split('/').includes('..'))
    throw new Error('Output path escapes package');
  if (
    (/\.(?:map|tsx?|mts|cts)$/.test(name) && !/\.d\.ts$/.test(name)) ||
    /\.(?:test|spec)\.[^/]+$/.test(name)
  )
    return inventory;
  if (/(?:^|\/)(?:__tests__|__fixtures__)(?:\/|$)/.test(name)) return inventory;
  const bytes = readFileSync(source);
  inspectFile(name, bytes, installedAs);
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, bytes);
  chmodSync(destination, stat.mode);
  inventory.push({ source, path: name, bytes: bytes.length, sha256: sha256(bytes) });
  return inventory;
}

export function auditDistributionDirectory(directory, root = directory, installedAs = '') {
  const stat = lstatSync(directory);
  if (stat.isSymbolicLink()) throw new Error('Distribution package must not contain a symlink');
  if (stat.isDirectory()) {
    for (const name of readdirSync(directory))
      auditDistributionDirectory(join(directory, name), root, installedAs);
    return;
  }
  if (!stat.isFile()) throw new Error('Distribution package must contain ordinary files');
  inspectFile(
    relative(root, directory).replaceAll('\\', '/'),
    readFileSync(directory),
    installedAs,
  );
}

export function npmCliPath() {
  const prefix = dirname(process.execPath);
  const candidates = [
    process.env.npm_execpath,
    join(prefix, 'node_modules/npm/bin/npm-cli.js'),
    join(prefix, '../lib/node_modules/npm/bin/npm-cli.js'),
  ];
  for (const candidate of candidates) {
    if (candidate?.endsWith('.js') && existsSync(candidate)) return realpathSync(candidate);
  }
  throw new Error('npm-cli.js could not be found for the selected Node installation');
}

export function isolatedEnvironment() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (
      // LYRE_APP_VERSION and LYRE_HOME would make an installed daemon impersonate or reach a
      // desktop host; candidates run only with their own home and reported version.
      /^(?:AMBLE_|LYRE_|PASEO_|NODE_OPTIONS$)/i.test(key) ||
      /npm.*token|token.*npm|node_auth_token/i.test(key)
    )
      delete env[key];
  }
  return env;
}

export function runCommand(
  command,
  args,
  { cwd, env, receipt, timeout = 120000, windowsVerbatimArguments = false } = {},
) {
  return new Promise((resolveResult, reject) => {
    const start = Date.now();
    const child = spawn(command, args, {
      cwd,
      env,
      windowsHide: true,
      windowsVerbatimArguments,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '',
      stderr = '',
      timedOut = false;
    child.stdout.on('data', (data) => {
      stdout += data;
    });
    child.stderr.on('data', (data) => {
      stderr += data;
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeout);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      const result = {
        command,
        args,
        startedAt: new Date(start).toISOString(),
        durationSeconds: (Date.now() - start) / 1000,
        exitCode,
        timedOut,
        stdout,
        stderr,
      };
      if (receipt) writeFileSync(receipt, JSON.stringify(result, null, 2) + '\n');
      resolveResult(result);
    });
  });
}
