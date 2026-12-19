import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import net from 'node:net';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { previewCliRegistry } from './lib/foundation-cli-registry.mjs';
import { auditInstalledCliTree } from './lib/foundation-cli-audit.mjs';
import {
  isolatedEnvironment,
  npmCliPath,
  npmDistributionTag,
  packageName,
  publishLibraries,
  readArguments,
  runCommand,
  sha256,
} from './lib/foundation-cli-distribution.mjs';

export function validateCliManifest(manifest, directory) {
  if (
    manifest.schemaVersion !== 1 ||
    manifest.packageName !== packageName('cli') ||
    manifest.tag !== npmDistributionTag(manifest.version)
  )
    throw new Error('Unexpected CLI distribution manifest');
  const expected = publishLibraries.map(packageName);
  if (
    JSON.stringify(manifest.publishOrder) !== JSON.stringify(expected) ||
    manifest.packages.length !== expected.length ||
    manifest.packages.at(-1)?.version !== manifest.version
  )
    throw new Error('CLI package inventory or publication order differs');
  const input = readFileSync(join(directory, 'input-inventory.json'));
  if (sha256(input) !== manifest.source.inventorySha256)
    throw new Error('Distribution input inventory changed');
  for (let index = 0; index < expected.length; index++) {
    const item = manifest.packages[index];
    if (item.name !== expected[index] || item.filename !== basename(item.filename))
      throw new Error('Unexpected npm archive identity or path');
    const bytes = readFileSync(join(directory, item.filename));
    const integrity = `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
    if (bytes.length !== item.size || sha256(bytes) !== item.sha256 || integrity !== item.integrity)
      throw new Error('CLI archive bytes changed');
  }
}

async function availableEndpoint() {
  const server = net.createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const address = `127.0.0.1:${server.address().port}`;
  await new Promise((done) => server.close(done));
  return address;
}

export function installedCliDirectory(prefix, platform = process.platform) {
  return join(
    prefix,
    platform === 'win32' ? 'node_modules' : 'lib/node_modules',
    packageName('cli'),
  );
}

export const foundationVersion = (manifest) => manifest.foundationVersion ?? manifest.version;

export function installedServerDirectory(cli) {
  const require = createRequire(join(cli, 'package.json'));
  let directory = dirname(require.resolve('@getpaseo/server/daemon-control'));
  for (;;) {
    const file = join(directory, 'package.json');
    if (existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).name === packageName('server'))
      return directory;
    if (dirname(directory) === directory) throw new Error('Installed server package not found');
    directory = dirname(directory);
  }
}

// The installed host must report the release version, as the desktop host reports its app
// version, keep the foundation version for plugin ranges, and pass the daemon's own self-update
// preflight against this npm global install without installing anything.
async function checkInstalledReleaseVersion(prefix, output, manifest, env) {
  const server = installedServerDirectory(installedCliDirectory(prefix));
  const runtime = join(server, 'dist/server/server');
  const load = (name) => import(pathToFileURL(join(runtime, name)).href);
  const versions = await load('daemon-version.js');
  const reported = versions.resolveDaemonVersion(undefined, {});
  const foundation = versions.resolveDaemonFoundationVersion();
  if (reported !== manifest.version || foundation !== foundationVersion(manifest))
    throw new Error('Installed daemon reports an unexpected release or foundation version');
  const desktop = versions.resolveDaemonVersion(undefined, { LYRE_APP_VERSION: manifest.version });
  if (desktop !== manifest.version) throw new Error('Desktop-managed version differs');
  const npmGlobal = await load('session/daemon/npm-global-cli.js');
  const origin = await load('session/daemon/install-origin.js');
  if (npmGlobal.PASEO_CLI_PACKAGE !== packageName('cli'))
    throw new Error('Installed self-update target is not the Amble CLI package');
  const npmPrefix = origin.resolveNpmGlobalPrefix(server);
  if (resolve(npmPrefix ?? '') !== resolve(prefix))
    throw new Error('Installed self-update would target a different npm prefix');
  let step = 0;
  const inspector = new npmGlobal.DefaultNpmGlobalPaseoCli(async (command, args) => {
    if (command !== 'npm' || args[0] !== '-g' || args[1] !== 'ls')
      throw new Error('Self-update preflight attempted an unexpected npm command');
    const userconfig = ['--userconfig', join(output, 'public.npmrc')];
    const result = await runCommand(process.execPath, [npmCliPath(), ...args, ...userconfig], {
      cwd: output,
      env,
      receipt: join(output, `self-update-inspect-${++step}.json`),
      timeout: 60000,
    });
    return { exitCode: result.exitCode ?? 1, stdout: result.stdout, stderr: result.stderr };
  });
  const install = await inspector.inspect({ prefix: npmPrefix });
  const refusal = origin.validateDaemonInstallOrigin(install, reported);
  if (install.version !== manifest.version || install.isLinked || refusal !== null)
    throw new Error(`Installed daemon would refuse self-update: ${refusal ?? install.version}`);
  return {
    reported,
    foundation,
    installedCliVersion: install.version,
    selfUpdatePreflight: 'passed',
  };
}

async function checkInstalledCommands(prefix, output, manifest, env) {
  const cli = installedCliDirectory(prefix);
  const records = [];
  let step = 0;
  const run = async (args, expected = 0) => {
    const result = await runCommand(process.execPath, [join(cli, 'bin/paseo'), ...args], {
      cwd: output,
      env,
      receipt: join(output, `command-${++step}.json`),
      timeout: 90000,
    });
    records.push(result);
    console.log(
      JSON.stringify({
        step,
        command: args.slice(0, 4),
        exitCode: result.exitCode,
        durationSeconds: result.durationSeconds,
      }),
    );
    if (
      (expected === 0 && result.exitCode !== 0) ||
      (expected !== 0 && result.exitCode === 0) ||
      result.timedOut
    )
      throw new Error(`Installed CLI command failed: step ${step}`);
    return result;
  };
  for (const alias of manifest.bins) {
    const shim = join(prefix, process.platform === 'win32' ? `${alias}.cmd` : `bin/${alias}`);
    if (!existsSync(shim)) throw new Error(`Installed alias missing: ${alias}`);
    let result;
    if (process.platform === 'win32') {
      if (/["%\r\n]/.test(shim)) throw new Error('Alias path cannot be safely passed to cmd');
      result = await runCommand(
        process.env.ComSpec ?? 'cmd.exe',
        ['/d', '/s', '/c', `""${shim}" --version"`],
        {
          cwd: output,
          env,
          receipt: join(output, `alias-${alias}.json`),
          timeout: 30000,
          windowsVerbatimArguments: true,
        },
      );
    } else
      result = await runCommand(shim, ['--version'], {
        cwd: output,
        env,
        receipt: join(output, `alias-${alias}.json`),
        timeout: 30000,
      });
    if (result.exitCode !== 0 || result.stdout.trim() !== manifest.version)
      throw new Error(`Installed alias version differs: ${alias}`);
  }
  const version = await run(['--version']);
  if (version.stdout.trim() !== manifest.version) throw new Error('Installed CLI version differs');
  const help = await run(['--help']);
  for (const command of ['daemon', 'project', 'workspace', 'provider', 'plugin'])
    if (!help.stdout.includes(command)) throw new Error('Installed command catalog is incomplete');
  // A new plugin targets the foundation runtime and the published SDK, and passes its own check.
  const pluginDirectory = join(mkdtempSync(join(output, 'plugin-')), 'release-check');
  await run(['plugin', 'init', pluginDirectory, '--json']);
  const pluginManifest = JSON.parse(
    readFileSync(join(pluginDirectory, 'amble-plugin.json'), 'utf8'),
  );
  const pluginPackage = JSON.parse(readFileSync(join(pluginDirectory, 'package.json'), 'utf8'));
  if (
    pluginManifest.requirements?.amble !== `>=${foundationVersion(manifest)}` ||
    pluginPackage.devDependencies?.['@amble/plugin'] !==
      `npm:${packageName('plugin')}@${manifest.version}`
  )
    throw new Error('Installed plugin scaffold targets the wrong runtime or SDK version');
  await run(['plugin', 'check', pluginDirectory, '--json']);
  const releaseVersion = await checkInstalledReleaseVersion(prefix, output, manifest, env);
  const home = mkdtempSync(join(output, 'daemon-home-'));
  const endpoint = await availableEndpoint();
  const require = createRequire(join(cli, 'package.json'));
  const control = await import(
    pathToFileURL(require.resolve('@getpaseo/server/daemon-control')).href
  );
  let instance;
  try {
    await run(['--json', 'status', '--home', home]);
    await run(['--json', 'daemon', 'start', '--home', home, '--listen', endpoint], 1);
    if (await control.readDaemonInstance(home))
      throw new Error('Removed launch option started a daemon');
    for (const [field, value] of [
      ['daemon.listen', endpoint],
      ['daemon.relay.enabled', 'false'],
      ['features.webUi.enabled', 'false'],
      ['features.dictation.enabled', 'false'],
      ['features.voiceMode.enabled', 'false'],
    ])
      await run(['--json', 'daemon', 'config', 'set', field, value, '--home', home]);
    const configuration = JSON.parse(
      (await run(['--json', 'daemon', 'config', 'get', 'daemon.listen', '--home', home])).stdout,
    );
    if (configuration.value !== endpoint) throw new Error('Installed config roundtrip differs');
    await run(['--json', 'daemon', 'start', '--home', home, '--timeout', '60']);
    instance = await control.readDaemonInstance(home);
    if (!instance) throw new Error('Installed daemon did not publish an instance');
    const readyDeadline = Date.now() + 30000;
    for (;;) {
      const status = JSON.parse((await run(['--json', 'status', '--home', home])).stdout);
      if (status.connectedDaemon === 'reachable' && typeof status.workerPid === 'number') break;
      if (Date.now() >= readyDeadline) throw new Error('Installed daemon status is incomplete');
      await new Promise((done) => setTimeout(done, 250));
    }
    await run(['--json', 'daemon', 'stop', '--home', home, '--force', '--timeout', '10']);
    const stopped = JSON.parse((await run(['--json', 'status', '--home', home])).stdout);
    if (stopped.connectedDaemon === 'reachable' || (await control.readDaemonInstance(home)))
      throw new Error('Installed daemon did not stop');
    return { passed: true, home, endpoint, instance, releaseVersion, records };
  } finally {
    const remaining = await control.readDaemonInstance(home);
    if (remaining)
      await control.stopDaemonInstance(home, {
        instance: instance ?? remaining,
        force: true,
        timeoutMs: 10000,
      });
  }
}

export async function smokeCliDistribution(options) {
  if (!options.manifest || !options.output) throw new Error('--manifest and --output are required');
  const manifestPath = resolve(options.manifest);
  const directory = dirname(manifestPath);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  validateCliManifest(manifest, directory);
  const output = resolve(options.output);
  if (existsSync(output))
    throw new Error('Acceptance output already exists; use a fresh directory');
  mkdirSync(output, { recursive: true });
  const start = Date.now();
  const registry = options.registry ? null : await previewCliRegistry(manifest, directory);
  if (options.registry && options.registry !== 'https://registry.npmjs.org/')
    throw new Error('Published acceptance only supports the official npm registry');
  const env = isolatedEnvironment();
  env.npm_config_cache = resolve(options.cache ?? join(output, 'npm-cache'));
  const prefix = join(output, 'install');
  const config = join(output, 'public.npmrc');
  writeFileSync(config, `registry=${registry?.url ?? options.registry}\n`);
  let result;
  try {
    const install = await runCommand(
      process.execPath,
      [
        npmCliPath(),
        'install',
        '--global',
        '--prefix',
        prefix,
        `${manifest.packageName}@${manifest.version}`,
        '--userconfig',
        config,
        '--registry',
        registry?.url ?? options.registry,
        '--no-audit',
        '--no-fund',
        '--allow-scripts=esbuild,node-pty,onnxruntime-node,msgpackr-extract',
        '--loglevel=warn',
      ],
      { env, cwd: output, receipt: join(output, 'install.json'), timeout: 300000 },
    );
    if (install.exitCode !== 0)
      throw new Error('Clean npm installation failed; see install receipt');
    const dependencyAudit = await auditInstalledCliTree({
      cli: installedCliDirectory(prefix),
      manifest,
      manifestSha256: sha256(readFileSync(manifestPath)),
      candidateDirectory: directory,
      output: join(output, 'dependency-audit.json'),
      cache: env.npm_config_cache,
    });
    result = await checkInstalledCommands(prefix, output, manifest, env);
    result.dependencyAudit = {
      passed: dependencyAudit.passed,
      receipt: 'dependency-audit.json',
      inventorySha256: dependencyAudit.inventorySha256,
      policy: dependencyAudit.policy,
    };
    result.source = manifest.source;
    result.manifestSha256 = sha256(readFileSync(manifestPath));
    result.durationSeconds = (Date.now() - start) / 1000;
    result.registry = registry
      ? 'local candidate registry with official external dependencies'
      : options.registry;
    writeFileSync(join(output, 'acceptance.json'), JSON.stringify(result, null, 2) + '\n');
    return result;
  } finally {
    if (registry) {
      writeFileSync(
        join(output, 'registry-requests.json'),
        JSON.stringify(registry.requests, null, 2) + '\n',
      );
      await new Promise((done) => registry.server.close(done));
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const result = await smokeCliDistribution(
      readArguments(process.argv.slice(2), ['manifest', 'output', 'registry', 'cache']),
    );
    console.log(
      JSON.stringify({
        passed: result.passed,
        durationSeconds: result.durationSeconds,
        manifestSha256: result.manifestSha256,
      }),
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
