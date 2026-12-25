import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { RELEASE_REPOSITORY as releaseRepository } from './lib/release-repository.mjs';

export { releaseRepository };
const foundation = 'app';

export function parseArguments(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 2) {
    const key = { '--stage': 'stage', '--commit': 'commit', '--target': 'target' }[args[index]];
    const value = args[index + 1];
    if (!key || !value || value.startsWith('--') || options[key]) {
      throw new Error('Use --stage PATH --commit FULL_SHA --target desktop|ios.');
    }
    options[key] = value;
  }
  if (
    !options.stage ||
    !/^[a-f0-9]{40}$/.test(options.commit ?? '') ||
    !['desktop', 'ios'].includes(options.target)
  ) {
    throw new Error(
      'A staging checkout, full lowercase commit SHA and desktop|ios target are required.',
    );
  }
  return options;
}

function run(command, args) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15_000,
    maxBuffer: 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `Read-only prerequisite failed: ${command}. Check its installation/configuration.`,
    );
  }
  return result.stdout.trim();
}

export function checkCheckout(stage, commit, execute = run) {
  const git = (args) => execute('git', ['-C', stage, ...args]);
  if (resolve(git(['rev-parse', '--show-toplevel'])) !== resolve(stage)) {
    throw new Error('Stage must be the checkout root.');
  }
  if (
    git(['rev-parse', 'HEAD']) !== commit ||
    git(['rev-parse', '--abbrev-ref', 'HEAD']) !== 'HEAD'
  ) {
    throw new Error('Stage must be detached at the requested commit.');
  }
  if (git(['status', '--porcelain', '--untracked-files=all'])) {
    throw new Error(
      'Staging source is dirty or has untracked files. Use a fresh detached checkout.',
    );
  }
  // Do not print remote URLs: they can embed credentials. Accept only credential-free approved forms.
  const remote = git(['remote', 'get-url', 'origin']);
  if (
    ![
      `https://github.com/${releaseRepository}`,
      `https://github.com/${releaseRepository}.git`,
      `git@github.com:${releaseRepository}.git`,
      `ssh://git@github.com/${releaseRepository}.git`,
    ].includes(remote)
  ) {
    throw new Error(`Staging origin must be the credential-free ${releaseRepository} GitHub URL.`);
  }
}

export function checkSource(stage, read = (path) => readFileSync(path, 'utf8')) {
  const text = (path) => read(join(stage, foundation, path));
  const desktop = JSON.parse(text('packages/desktop/package.json'));
  const builder = text('packages/desktop/electron-builder.yml');
  const identity = text('packages/app/amble-product.cjs');
  const config = text('packages/app/app.config.js');
  const display = JSON.parse(text('packages/app/amble-version.json'));
  if (
    !/^\d+\.\d+\.\d+$/.test(desktop.version) ||
    desktop.version !== display.version ||
    // The desktop build runs electron-builder directly, through run-electron-builder.cjs (which
    // passes every argument through and only retries a Windows unpack rename), or through the
    // build:package script that wraps it, always with --publish never.
    !/(?:^|&& )(?:electron-builder|node scripts\/run-electron-builder\.cjs) --config electron-builder\.yml --publish never$|(?:^|&& )npm run build:package -- --publish never$/.test(
      desktop.scripts?.build ?? '',
    )
  ) {
    throw new Error(
      'Review desktop/mobile display version alignment and non-publishing build command.',
    );
  }
  for (const line of [
    'appId: net.lyrestudio.lyre.desktop',
    'productName: Amble',
    '  executableName: Amble',
    'publish: null',
    'afterPack: ./scripts/after-pack.js',
    'afterSign: ./scripts/after-sign.js',
  ]) {
    if (!builder.split(/\r?\n/).includes(line)) {
      throw new Error(
        'Foundation desktop identity or packaging hooks changed; review before building.',
      );
    }
  }
  if (
    !identity.includes(': "net.lyrestudio.lyre";') ||
    !identity.includes('ios: { ...ios, bundleIdentifier: iosBundleIdentifier }') ||
    !identity.includes('const { eas: _eas, ...extra } = expo.extra;') ||
    !config.includes('export default applyAmbleIdentity({') ||
    !config.includes('const appVariant = process.env.APP_VARIANT ?? "production";')
  ) {
    throw new Error('Review the iOS identity, production variant and removed upstream EAS owner.');
  }
  return {
    displayVersion: display.version,
    iosBundleIdentifier: 'net.lyrestudio.lyre',
  };
}

const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`;

export function buildInstructions({ stage, target, arch }) {
  const cwd = quote(posix.join(stage, foundation));
  if (target === 'desktop') {
    return [
      `cd ${cwd}`,
      '# After locked dependencies and reviewed native preparation are ready:',
      `APP_VARIANT=production CSC_IDENTITY_AUTO_DISCOVERY=false npm run build:desktop -- --mac dmg zip --${arch} --publish never -c.mac.identity=null -c.mac.notarize=false -c.forceCodeSigning=false`,
      '# Unsigned packaging does not run afterSign smoke; test the exact unpacked app explicitly:',
      `node packages/desktop/e2e/packaged-app-smoke.js --app ${quote(`packages/desktop/release/${arch === 'arm64' ? 'mac-arm64' : 'mac'}/Amble.app`)}`,
      '# Inspect DMG/ZIP identity, legal payload and hashes before private testing; install/upgrade acceptance is separate.',
    ];
  }
  return [
    `cd ${cwd}`,
    'npm run build:app-deps',
    'npm run build:terminal-webview --workspace=@getpaseo/app',
    'cd packages/app',
    '# Generate only in disposable staging; this removes an existing generated iOS tree:',
    'APP_VARIANT=production EXPO_PUBLIC_AMBLE_QA_PHONE_PREVIEW=1 npx --no-install expo prebuild --platform ios --clean --no-install --non-interactive',
    'cd ios',
    'pod install',
    'node ../../../../scripts/verify-foundation-ios-native-graph.mjs .',
    '# Discover the generated workspace/scheme; use the returned names in the next command:',
    'xcodebuild -list',
    '# Replace every placeholder with the owned signing configuration; this builds without installing or submitting:',
    'APP_VARIANT=production EXPO_PUBLIC_AMBLE_QA_PHONE_PREVIEW=1 xcodebuild -workspace <generated.xcworkspace> -scheme <generated-scheme> -configuration Release -destination generic/platform=iOS -derivedDataPath <new-output-directory> DEVELOPMENT_TEAM=<owned-team> CODE_SIGN_STYLE=Manual PROVISIONING_PROFILE_SPECIFIER=<owned-profile> build',
    '# No -allowProvisioningUpdates: provision the intended test device/profile separately through the owner.',
  ];
}

export function preflight(options, dependencies = {}) {
  const platform = dependencies.platform ?? process.platform;
  const arch = dependencies.arch ?? process.arch;
  if (platform !== 'darwin' || !['arm64', 'x64'].includes(arch)) {
    throw new Error(
      'Run this read-only preflight on the intended macOS arm64 or x64 build machine.',
    );
  }
  const stage = (dependencies.canonical ?? realpathSync)(options.stage);
  const execute = dependencies.execute ?? run;
  checkCheckout(stage, options.commit, execute);
  const identity = checkSource(stage, dependencies.read);
  const probes = [
    ['npm', ['--version']],
    ['xcodebuild', ['-version']],
    ['xcrun', ['--find', 'clang']],
  ];
  if (options.target === 'ios') probes.push(['pod', ['--version']]);
  for (const [command, args] of probes) execute(command, args);
  return {
    stage,
    commit: options.commit,
    target: options.target,
    arch,
    ...identity,
    repository: releaseRepository,
    preflightOnly: true,
    repositoryVisibility: 'Not queried; origin match does not attest GitHub visibility.',
    dependencies:
      'Not installed or attested. Prepare locked dependencies and reviewed native binaries first.',
    signing:
      options.target === 'desktop'
        ? 'Unsigned private test only.'
        : 'Not inspected; intended owned team/profile required.',
    commands: buildInstructions({ stage, target: options.target, arch }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const result = preflight(parseArguments(process.argv.slice(2)));
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
