import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  openSync,
  closeSync,
  unlinkSync,
  lstatSync,
  readFileSync,
  readlinkSync,
  readdirSync,
  realpathSync as portableRealpathSync,
  existsSync,
  mkdirSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFoundationVersions } from '../bump-foundation-version.mjs';
import speechIntegrity from '../../app/packages/server/src/server/speech/providers/local/sherpa/native-runtime/integrity.cjs';
import { verifyPreparedGrammars, vendorRelative as grammarVendorRelative } from './prepared-grammars.mjs';

const repository = fileURLToPath(new URL('../../', import.meta.url));
// Windows' native resolver avoids repeated JavaScript ancestor probing for each
// prepared dependency. Every entry still receives its own canonical-path check.
const realpathSync =
  process.platform === 'win32' ? portableRealpathSync.native : portableRealpathSync;
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const foundation = 'app';
export const legalNames = [
  'third-party-notices.txt',
  'PASEO-LICENSE.txt',
  'OpenDots-LICENSE.txt',
  'Orca-LICENSE.txt',
  'expo-two-way-audio-LICENSE.txt',
  'astro-LICENSE.txt',
  'DeskPad-LICENSE.txt',
  'HeadTTS-English-LICENSE.txt',
  'CMUdict-NOTICE.txt',
  'third-party-notices.generated.txt',
  'manifest.json',
];

function inside(parent, child) {
  const path = relative(parent, child);
  return path === '' || (!path.startsWith('..') && !isAbsolute(path));
}
function samePath(left, right) {
  if (process.platform !== 'win32') return left === right;
  if (left.toLowerCase() === right.toLowerCase()) return true;
  const leftStat = lstatSync(left, { bigint: true });
  const rightStat = lstatSync(right, { bigint: true });
  return (
    leftStat.isDirectory() &&
    rightStat.isDirectory() &&
    leftStat.ino !== 0n &&
    leftStat.dev === rightStat.dev &&
    leftStat.ino === rightStat.ino
  );
}
function git(stage, args) {
  const result = spawnSync('git', ['-C', stage, ...args], {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 32 * 1024 ** 2,
  });
  if (result.error || result.status !== 0) throw new Error('Candidate Git prerequisite failed.');
  return result.stdout;
}
function generated(path, allowProtocolValidator) {
  return (
    /^(?:node_modules|app\/node_modules)(?:\/|$)/.test(path) ||
    /^app\/packages\/[^/]+\/(?:node_modules|dist)(?:\/|$)/.test(path) ||
    /^app\/packages\/app\/\.expo(?:\/|$)/.test(path) ||
    /^app\/packages\/expo-two-way-audio\/build(?:\/|$)/.test(path) ||
    (allowProtocolValidator &&
      (path === 'app/packages/protocol/src/generated/validation/ws-outbound.aot.ts' ||
        path === 'app/packages/protocol/src/generated/validation/message-defaults.ts' ||
        path === 'app/packages/highlight/src/generated/pierre-assets.ts' ||
        path === 'app/packages/highlight/src/generated/pierre-scopes.json')) ||
    /^app\/packages\/desktop\/\.cache(?:\/|$)/.test(path) ||
    /^app\/packages\/desktop\/release(?:\/|$)/.test(path) ||
    path === sourceMapToolingPath
  );
}

// Manifest schema: {schemaVersion:1, commit, files:[{path,type:'file'|'symlink',sha256,bytes}]}.
// It must be supplied with an independently recorded digest; this tool never captures or blesses source.
export function verifyFrozenSource(
  { stage, manifest, manifestSha256, commit, allowProtocolValidator = false },
  liveRoot = repository,
  { verifyAndroidInputs, verifyAndroidBuildOutput, verifyDesktopBuildOutput } = {},
) {
  stage = realpathSync(stage);
  if (inside(realpathSync(liveRoot), stage))
    throw new Error('Use a separate frozen staging checkout, not the live workspace.');
  if (!/^[a-f0-9]{40}$/.test(commit) || !/^[a-f0-9]{64}$/.test(manifestSha256))
    throw new Error('Pinned commit and manifest digest are required.');
  const manifestStat = lstatSync(manifest);
  if (!manifestStat.isFile() || manifestStat.isSymbolicLink() || manifestStat.size > 64 * 1024 ** 2)
    throw new Error('Invalid source manifest prerequisite.');
  const bytes = readFileSync(manifest);
  if (sha256(bytes) !== manifestSha256) throw new Error('Source manifest digest mismatch.');
  const inventory = JSON.parse(bytes);
  if (
    inventory.schemaVersion !== 1 ||
    inventory.commit !== commit ||
    !Array.isArray(inventory.files)
  )
    throw new Error('Invalid source manifest schema or commit.');
  if (
    git(stage, ['rev-parse', 'HEAD']).trim() !== commit ||
    git(stage, ['rev-parse', '--abbrev-ref', 'HEAD']).trim() !== 'HEAD'
  )
    throw new Error('Candidate must be detached at the pinned commit.');
  if (!samePath(realpathSync(git(stage, ['rev-parse', '--show-toplevel']).trim()), stage))
    throw new Error('Stage must be the checkout root.');
  if (git(stage, ['status', '--porcelain', '--untracked-files=no']).trim())
    throw new Error('Candidate tracked source is dirty.');
  const tree = new Map(
    git(stage, ['ls-tree', '-rz', commit])
      .split('\0')
      .filter(Boolean)
      .map((entry) => {
        const [header, path] = entry.split('\t');
        const mode = header.split(' ')[0];
        if (!['100644', '100755', '120000'].includes(mode))
          throw new Error('Unsupported source tree entry.');
        return [path, mode === '120000' ? 'symlink' : 'file'];
      }),
  );
  if (!tree.size || tree.size !== inventory.files.length)
    throw new Error('Source manifest is incomplete.');
  const seen = new Set();
  for (const entry of inventory.files) {
    const path = entry.path;
    if (
      typeof path !== 'string' ||
      path.includes('\\') ||
      path.split('/').some((part) => !part || part === '..' || part === '.') ||
      isAbsolute(path)
    )
      throw new Error('Invalid source manifest path.');
    if (seen.has(path) || tree.get(path) !== entry.type)
      throw new Error('Manifest does not match the complete committed tree.');
    seen.add(path);
    const full = join(stage, path);
    const stat = lstatSync(full);
    if (!inside(stage, realpathSync(full))) throw new Error('Source link escapes candidate.');
    if (entry.type === 'symlink' ? !stat.isSymbolicLink() : !stat.isFile() || stat.isSymbolicLink())
      throw new Error('Source entry type changed.');
    const content = entry.type === 'symlink' ? Buffer.from(readlinkSync(full)) : readFileSync(full);
    if (content.length !== entry.bytes || sha256(content) !== entry.sha256)
      throw new Error('Candidate source differs from frozen manifest.');
  }
  verifySourceMapToolingDeclaration(stage, tree);
  // Prepared dependencies may contain workspace links, but never links back into a live checkout.
  const visitedInputDirectories = new Set();
  let inspectedInputs = 0;
  function validateInputLinks(full) {
    if (++inspectedInputs > 1_000_000)
      throw new Error('Candidate input link inspection exceeded its bound.');
    const stat = lstatSync(full);
    const canonical = realpathSync(full);
    if (!inside(stage, canonical)) throw new Error('Prepared input link escapes candidate.');
    if (stat.isSymbolicLink()) {
      validateInputDirectory(canonical);
    } else if (stat.isDirectory()) {
      validateInputDirectory(full);
    } else if (!stat.isFile()) {
      throw new Error('Unsupported prepared input entry.');
    }
  }
  function validateInputDirectory(full) {
    if (visitedInputDirectories.has(full) || !lstatSync(full).isDirectory()) return;
    visitedInputDirectories.add(full);
    for (const name of readdirSync(full)) validateInputLinks(join(full, name));
  }
  // Do not trust .gitignore or manifest-provided exclusions: ignored source can affect builds too.
  function scan(dir, prefix = '') {
    for (const name of readdirSync(dir)) {
      const path = prefix + name;
      if (path === '.git') continue;
      const full = join(dir, name);
      const stat = lstatSync(full);
      if (
        path ===
        'app/packages/server/src/server/speech/providers/local/sherpa/native-runtime/assets'
      ) {
        const runtime = path.slice(0, -'/assets'.length);
        const integrityPath = `${runtime}/integrity.cjs`;
        const descriptorPath = `${runtime}/source.json`;
        if (
          !seen.has(integrityPath) ||
          !seen.has(descriptorPath) ||
          !readFileSync(join(stage, integrityPath)).equals(
            readFileSync(join(repository, integrityPath)),
          )
        )
          throw new Error('Prepared speech integrity tooling or descriptor is not frozen.');
        validateInputLinks(full);
        const target = `${process.platform}-${process.arch}`;
        if (
          !stat.isDirectory() ||
          stat.isSymbolicLink() ||
          readdirSync(full).sort().join('|') !== target
        )
          throw new Error('Prepared speech target inventory differs from the native host.');
        speechIntegrity.verifyNativeSpeechPayload(
          join(full, target),
          target,
          JSON.parse(readFileSync(join(stage, descriptorPath), 'utf8')),
        );
        continue;
      }
      // Code-only seam for the Android producer's separately pinned native inventory.
      // Desktop callers and CLI options cannot opt into a generic ignored-input bypass.
      if (path === 'app/packages/app/android' && verifyAndroidInputs) {
        validateInputLinks(full);
        verifyAndroidInputs(full);
        continue;
      }
      // The restored Markdown highlight grammars are accepted only when they equal the committed inventory.
      if (
        path === `${grammarVendorRelative}/grammars` ||
        path === `${grammarVendorRelative}/tree-sitter`
      ) {
        verifyPreparedGrammars(stage);
        continue;
      }
      if (verifyAndroidBuildOutput?.(path, full)) {
        validateInputLinks(full);
        continue;
      }
      if (verifyDesktopBuildOutput?.(path, full)) {
        validateInputLinks(full);
        continue;
      }
      if (generated(path, allowProtocolValidator)) {
        validateInputLinks(full);
        verifyPreparedSourceMapTooling(stage, path, tree);
        continue;
      }
      if (stat.isDirectory() && !stat.isSymbolicLink()) scan(full, path + '/');
      else if (!seen.has(path))
        throw new Error(`Additional non-generated candidate input is not in the manifest: ${path}`);
    }
  }
  scan(stage);
  return { stage, commit, manifestSha256, sourceFiles: tree.size };
}

export function verifyPreparedDependencies(stage) {
  const lock = JSON.parse(readFileSync(join(stage, foundation, 'package-lock.json'), 'utf8'));
  const hiddenPath = join(stage, foundation, 'node_modules/.package-lock.json');
  if (!existsSync(hiddenPath))
    throw new Error(
      'Prepare locked dependencies and reviewed native patches in staging before packaging.',
    );
  const hidden = JSON.parse(readFileSync(hiddenPath, 'utf8'));
  if (!hidden.packages || !lock.packages || hidden.lockfileVersion !== lock.lockfileVersion)
    throw new Error('Prepared dependency lock metadata is invalid.');
  let installedPackages = 0;
  for (const [path, installed] of Object.entries(hidden.packages)) {
    if (installed.link) continue;
    const expected = lock.packages[path];
    if (
      !expected ||
      ['version', 'resolved', 'integrity'].some((key) => installed[key] !== expected[key])
    )
      throw new Error('Prepared dependency lock metadata differs from frozen lock.');
    installedPackages++;
  }
  if (!installedPackages) throw new Error('Prepared dependency inventory is empty.');
  return {
    installedPackages,
    packageLockSha256: sha256(readFileSync(join(stage, foundation, 'package-lock.json'))),
    validation: 'lock-metadata-only; native preparation remains a coordinator prerequisite',
  };
}

export function auditLegalResources(stage, unpacked) {
  const legal = join(unpacked, 'resources/legal');
  if (
    !lstatSync(legal).isDirectory() ||
    lstatSync(legal).isSymbolicLink() ||
    readdirSync(legal).sort().join('|') !== [...legalNames].sort().join('|')
  )
    throw new Error('Candidate legal file inventory differs.');
  for (const name of legalNames) {
    const packaged = join(legal, name);
    const original = join(stage, foundation, 'packages/app/assets/legal', name);
    for (const file of [packaged, original]) {
      const stat = lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink())
        throw new Error('Candidate legal resources must be regular files.');
    }
    if (!readFileSync(packaged).equals(readFileSync(original)))
      throw new Error('Candidate legal bytes differ from frozen source.');
  }
  return legalNames.length;
}

export function parseArguments(args) {
  const options = {};
  const flags = {
    '--stage': 'stage',
    '--manifest': 'manifest',
    '--manifest-sha256': 'manifestSha256',
    '--commit': 'commit',
    '--evidence': 'evidence',
  };
  for (let index = 0; index < args.length; index++) {
    const key = flags[args[index]];
    const value = args[++index];
    if (!key || !value || value.startsWith('--') || options[key])
      throw new Error(
        'Expected --stage, --manifest, --manifest-sha256, --commit and a new --evidence directory.',
      );
    options[key] = value;
  }
  if (Object.values(flags).some((key) => !options[key]))
    throw new Error(
      'Frozen staging prerequisites are required; this command never captures live source.',
    );
  return options;
}

export function executeDesktopCandidate(
  options,
  {
    toolingFiles,
    command,
    args,
    audit,
    buildEnv = {},
    requiredSmoke = ['Packaged desktop smoke passed:'],
    runBuild = spawnSync,
    verifyDesktopBuildOutput,
  },
) {
  const source = verifyFrozenSource(options);
  const gitDirectory = realpathSync(git(source.stage, ['rev-parse', '--absolute-git-dir']).trim());
  const lockPath = join(gitDirectory, 'amble-desktop-candidate.lock');
  const lock = openSync(lockPath, 'wx');
  let pendingBuild = false;
  try {
    for (const file of ['lib/foundation-desktop-candidate.mjs', ...toolingFiles]) {
      if (
        !readFileSync(join(source.stage, 'scripts', file)).equals(
          readFileSync(join(repository, 'scripts', file)),
        )
      ) {
        throw new Error(
          'Candidate tooling differs from frozen source; use the reviewed matching wrapper.',
        );
      }
    }
    const dependencies = verifyPreparedDependencies(source.stage);
    // One version identity for the candidate: the desktop package is what
    // Electron reports and what the bundled daemon mirrors, the app file is what
    // the renderer displays, and the lock is what the frozen install resolves. A
    // candidate whose three disagree is refused before a build starts.
    const identity = checkFoundationVersions(source.stage);
    if (!identity.aligned) {
      throw new Error(
        `Staged version identity differs: desktop ${identity.desktopVersion}, app ${identity.appVersion}, lock ${identity.lockVersion}.`,
      );
    }
    const config = readFileSync(
      join(source.stage, foundation, 'packages/desktop/electron-builder.yml'),
      'utf8',
    );
    for (const expected of [
      'appId: net.lyrestudio.lyre.desktop',
      '  executableName: Amble',
      '  executableName: amble-desktop',
      'publish: null',
      'afterPack: ./scripts/after-pack.js',
    ]) {
      if (!config.split(/\r?\n/).includes(expected))
        throw new Error(
          'Staged foundation identity or packaging gates changed; explicit review required.',
        );
    }
    // macOS (Amble.app) and Windows (Amble.exe) each declare the Amble executable.
    if (config.split(/\r?\n/).filter((line) => line === '  executableName: Amble').length !== 2)
      throw new Error(
        'Staged foundation identity or packaging gates changed; explicit review required.',
      );
    const evidence = resolve(options.evidence);
    if (inside(source.stage, evidence) || existsSync(evidence))
      throw new Error('Use a new evidence directory outside frozen staging.');
    const release = join(source.stage, foundation, 'packages/desktop/release');
    if (existsSync(release) && readdirSync(release).length)
      throw new Error(
        'Candidate output already exists; do not overwrite frozen artifact evidence.',
      );
    mkdirSync(evidence);
    const env = {
      ...process.env,
      ...buildEnv,
      APP_VARIANT: 'production',
      // A candidate is an account-capable distribution. Caller environment cannot disable this.
      AMBLE_REQUIRE_ACCOUNT_CONFIG: '1',
      PASEO_DESKTOP_SMOKE: '1',
      PASEO_DESKTOP_SMOKE_ARTIFACT_DIR: evidence,
      CSC_IDENTITY_AUTO_DISCOVERY: 'false',
    };
    const result = runBuild(command, args, {
      cwd: join(source.stage, foundation),
      env,
      windowsHide: true,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 ** 2,
      diagnostics: { evidence, source, requiredSmoke },
    });
    const finish = (result) => {
      // Local diagnostic artifact only; never printed or included in release assets.
      if (!result.diagnosticsPersisted)
        writeFileSync(join(evidence, 'build.log'), (result.stdout ?? '') + (result.stderr ?? ''));
      // Preserve the actual child outcome before a source or payload guard can throw.
      // This receipt is diagnostic evidence, never candidate acceptance.
      writeFileSync(
        join(evidence, 'build-result.json'),
        JSON.stringify(
          {
            schemaVersion: 1,
            source,
            exitCode: result.status ?? null,
            signal: result.signal ?? null,
            errorCode: result.error?.code ?? null,
            diagnostics: result.receipt ?? null,
            recordedAt: new Date().toISOString(),
            acceptance: 'not evaluated',
          },
          null,
          2,
        ) + '\n',
      );
      result.recordPhase?.('source-revalidation-before-audit');
      verifyFrozenSource({ ...options, allowProtocolValidator: true }, repository, {
        verifyDesktopBuildOutput,
      });
      if (
        result.error ||
        result.status !== 0 ||
        requiredSmoke.some((marker) => !result.stdout?.includes(marker))
      )
        throw new Error(
          'Candidate build/smoke failed or mandatory smoke evidence is missing; inspect local evidence.',
        );
      result.recordPhase?.('mandatory-artifact-audits');
      const candidate = audit(source.stage);
      result.recordPhase?.('source-revalidation-after-audit');
      verifyFrozenSource({ ...options, allowProtocolValidator: true }, repository, {
        verifyDesktopBuildOutput,
      });
      result.recordPhase?.('candidate-acceptance-record-write');
      writeFileSync(
        join(evidence, 'candidate.json'),
        JSON.stringify(
          {
            schemaVersion: 1,
            source,
            dependencies,
            candidate,
            publication: 'never',
            installation: 'not performed',
          },
          null,
          2,
        ),
      );
      return candidate;
    };
    if (result instanceof Promise) {
      pendingBuild = true;
      return result.then(finish).finally(() => {
        closeSync(lock);
        unlinkSync(lockPath);
      });
    }
    return finish(result);
  } finally {
    if (!pendingBuild) {
      closeSync(lock);
      unlinkSync(lockPath);
    }
  }
}

const sourceMapPolicyPath = 'scripts/lib/source-map-policy';
const sourceMapToolingPath = `${sourceMapPolicyPath}/tooling/node_modules`;
const sourceMapFrozenContracts = [
  'tooling/package.json',
  'tooling/package-lock.json',
  'index.cjs',
  'jsonc-data.cjs',
  'ast-policy.cjs',
  'routed-backend.cjs',
  'hermes-backend.cjs',
  'babel-runtime-pins.json',
  'hermes-runtime-pins.json',
];

function requireFrozenSourceMapContracts(frozenTree) {
  if (
    sourceMapFrozenContracts.some(
      (path) => frozenTree.get(`${sourceMapPolicyPath}/${path}`) !== 'file',
    )
  )
    throw new Error('SOURCE_MAP_TOOLING_NOT_FROZEN');
}

function verifySourceMapToolingDeclaration(stage, frozenTree) {
  if (!frozenTree.has(`${sourceMapPolicyPath}/tooling/package.json`)) return;
  requireFrozenSourceMapContracts(frozenTree);
  const modules = join(stage, sourceMapToolingPath);
  if (!existsSync(modules)) throw new Error('SOURCE_MAP_PREPARED_TOOLING_MISSING');
}

function installedSourceMapPackages(modules) {
  return readdirSync(modules)
    .filter((name) => !['.bin', '.package-lock.json'].includes(name))
    .flatMap((name) =>
      name.startsWith('@')
        ? readdirSync(join(modules, name)).map((child) => `${name}/${child}`)
        : [name],
    )
    .sort();
}

function verifySourceMapPackageLock(stage, modules) {
  const owner = join(stage, sourceMapPolicyPath, 'tooling');
  const metadata = JSON.parse(readFileSync(join(owner, 'package.json'), 'utf8'));
  const lock = JSON.parse(readFileSync(join(owner, 'package-lock.json'), 'utf8'));
  const root = lock.packages?.[''];
  if (
    lock.lockfileVersion !== 3 ||
    root?.name !== metadata.name ||
    root.version !== metadata.version ||
    JSON.stringify(Object.entries(root.dependencies ?? {}).sort()) !==
      JSON.stringify(Object.entries(metadata.dependencies ?? {}).sort())
  )
    throw new Error('SOURCE_MAP_TOOLING_LOCK_MISMATCH');
  const packages = Object.entries(lock.packages)
    .filter(([path]) => path !== '')
    .map(([path, selected]) => {
      if (!/^node_modules\/(?:@[^/]+\/)?[^/]+$/.test(path) || selected.link)
        throw new Error('SOURCE_MAP_TOOLING_LOCK_MISMATCH');
      const name = path.slice('node_modules/'.length);
      const directory = join(modules, name);
      const info = lstatSync(directory);
      if (
        !info.isDirectory() ||
        info.isSymbolicLink() ||
        !samePath(realpathSync(directory), directory)
      )
        throw new Error('SOURCE_MAP_PROVIDER_IDENTITY');
      const actual = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
      if (actual.name !== name || actual.version !== selected.version)
        throw new Error('SOURCE_MAP_PROVIDER_VERSION');
      if (metadata.dependencies?.[name] && metadata.dependencies[name] !== selected.version)
        throw new Error('SOURCE_MAP_TOOLING_LOCK_MISMATCH');
      return name;
    })
    .sort();
  if (JSON.stringify(packages) !== JSON.stringify(installedSourceMapPackages(modules)))
    throw new Error('SOURCE_MAP_TOOLING_PACKAGE_INVENTORY');
}

function verifyPreparedSourceMapTooling(stage, path, frozenTree) {
  if (path !== sourceMapToolingPath) return;
  requireFrozenSourceMapContracts(frozenTree);
  const modules = join(stage, sourceMapToolingPath);
  const info = lstatSync(modules);
  if (!info.isDirectory() || info.isSymbolicLink() || !samePath(realpathSync(modules), modules))
    throw new Error('SOURCE_MAP_PROVIDER_ROOT');
  verifySourceMapPackageLock(stage, modules);
  const owner = join(stage, sourceMapPolicyPath);
  const lookup = createRequire(join(owner, 'tooling/package.json'));
  const acornPath = join(modules, 'acorn/dist/acorn.js');
  const jsxPath = join(modules, 'acorn-jsx/index.js');
  if (lookup.resolve('acorn') !== acornPath || lookup.resolve('acorn-jsx') !== jsxPath)
    throw new Error('SOURCE_MAP_PROVIDER_IDENTITY');
  const acorn = lookup('acorn');
  const jsx = lookup('acorn-jsx');
  const peer = createRequire(join(modules, 'acorn-jsx/package.json'))('acorn');
  lookup(join(owner, 'index.cjs')).createLexicalParser(
    acorn,
    jsx,
    peer,
    JSON.parse(readFileSync(join(modules, 'acorn-jsx/package.json'), 'utf8')),
  );
  // Existing frozen provider checks bind Babel/Hermes assets and resolution identities.
  lookup(join(owner, 'routed-backend.cjs')).loadRoutedBackend();
}
