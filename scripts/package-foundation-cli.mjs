import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { prepareCliShrinkwrap } from './lib/foundation-cli-lock.mjs';
import {
  verifyWebUiBuild,
  webUiSourceDigest,
  webUiCompiledDigest,
  verifyWebUiMetroInputs,
} from '../app/scripts/daemon-web-ui-assets.mjs';
import {
  copyDistributionTree,
  applyReleaseVersion,
  applyRuntimeNamespace,
  auditDistributionDirectory,
  distributionLicense,
  distributionManifest,
  installedPackagePath,
  isolatedEnvironment,
  npmCliPath,
  npmDistributionTag,
  packageName,
  publishLibraries,
  readArguments,
  releaseVersions,
  runCommand,
  sha256,
} from './lib/foundation-cli-distribution.mjs';

export function verifyPreparedCliWebUi(foundation) {
  const webUi = verifyWebUiBuild(
    join(foundation, 'packages/server/dist/server'),
    webUiSourceDigest(foundation),
    webUiCompiledDigest(foundation),
  );
  verifyWebUiMetroInputs(foundation, webUi);
  return webUi;
}

export async function prepareCliDistribution(options) {
  if (
    !options.foundation ||
    !options.output ||
    !/^[a-f0-9]{40}$/.test(options['source-commit'] ?? '')
  )
    throw new Error('--foundation, --output and a 40-hex --source-commit are required');
  const foundation = resolve(options.foundation);
  const repository = dirname(foundation);
  const output = resolve(options.output);
  const inFoundation = relative(foundation, output);
  if (inFoundation === '' || (!inFoundation.startsWith('..') && !inFoundation.includes(':')))
    throw new Error('Output must be outside the prepared foundation');
  if (existsSync(output))
    throw new Error('Output already exists; preserve it and select a fresh directory');
  if (!lstatSync(foundation).isDirectory() || lstatSync(foundation).isSymbolicLink())
    throw new Error('Foundation must be an ordinary prepared directory');
  const webUi = verifyPreparedCliWebUi(foundation);
  const originals = Object.fromEntries(
    publishLibraries.map((library) => [
      library,
      JSON.parse(readFileSync(join(foundation, 'packages', library, 'package.json'), 'utf8')),
    ]),
  );
  const { versions, sourceVersions } = releaseVersions(originals, options['release-version']);
  const tag = npmDistributionTag(versions.cli);
  const manifests = Object.fromEntries(
    publishLibraries.map((library) => [
      library,
      distributionManifest(originals[library], versions, library, sourceVersions),
    ]),
  );
  const legal = resolve(options.legal ?? join(foundation, 'packages/app/assets/legal'));
  mkdirSync(output, { recursive: true });
  const publicConfig = join(output, 'public.npmrc');
  writeFileSync(publicConfig, 'registry=https://registry.npmjs.org/\n');
  const packages = [],
    inputs = [];
  const start = Date.now();
  for (const library of publishLibraries) {
    const source = join(foundation, 'packages', library);
    const stage = join(output, 'packages', library);
    const inventory = [];
    const installedAs = installedPackagePath(library);
    copyDistributionTree(join(source, 'dist'), join(stage, 'dist'), inventory, stage, installedAs);
    if (library === 'cli')
      copyDistributionTree(join(source, 'bin'), join(stage, 'bin'), inventory, stage, installedAs);
    const adaptations = applyRuntimeNamespace(stage, library, tag);
    if (versions[library] !== sourceVersions[library])
      adaptations.push(
        ...applyReleaseVersion(stage, library, sourceVersions[library], versions[library]),
      );
    const apache = distributionLicense(library) === 'Apache-2.0';
    copyDistributionTree(
      apache ? join(foundation, 'LICENSE') : join(repository, 'LICENSE'),
      join(stage, 'LICENSE'),
      inventory,
      stage,
    );
    copyDistributionTree(join(repository, 'NOTICE'), join(stage, 'NOTICE'), inventory, stage);
    copyDistributionTree(
      join(foundation, 'LICENSE'),
      join(stage, 'PASEO-LICENSE'),
      inventory,
      stage,
    );
    copyDistributionTree(legal, join(stage, 'legal'), inventory, stage);
    const manifest = manifests[library];
    writeFileSync(join(stage, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
    const install = `npm install --global ${packageName('cli')}${tag === 'latest' ? '' : '@beta'}`;
    const readme =
      library === 'cli'
        ? `# Amble CLI\n\nControl Amble projects, workspaces and AI agents from your terminal.\n\nRequires Node.js 22.12 or newer.\n\n\`\`\`sh\n${install}\nlyre --version\nlyre --help\n\`\`\`\n\nThe lyre, lyre-foundation, amble-foundation and paseo commands use the same CLI.\n\n\`\`\`sh\nlyre daemon status\nlyre project ls\nlyre ls\nlyre --host your-computer:6767 project ls\n\`\`\`\n\nStart a standalone host with \`lyre daemon start\`; stop it with \`lyre daemon stop\`.\nExisting host access and provider setup still apply. Repeat the install command\nto update, preserving your existing Amble profile.\n`
        : `# Amble ${library} runtime\n\nRuntime dependency of the Amble CLI. Install the CLI with:\n\n\`\`\`sh\n${install}\n\`\`\`\n`;
    writeFileSync(
      join(stage, 'README.md'),
      readme +
        `\n[Documentation](https://github.com/AmbleCode/Amble#readme) · [Desktop downloads](https://github.com/AmbleCode/amble-releases/releases)\n\n${apache ? 'This package is licensed under Apache-2.0' : "Amble's own code is source available under PolyForm Shield 1.0.0"}; see LICENSE and NOTICE.\nPaseo-derived code keeps its own terms; see PASEO-LICENSE and legal/ for notices.\nThis distribution changes the npm namespace and dependency aliases, adds the\nlyre executable, and omits tests, source maps and implementation source.\nGenerated SDK declarations are retained.\n\nThe initial npm release is qualified on Windows x64 with Node.js 24.\nWindows image-input and process helpers are included. macOS native helpers\nand installed macOS/Linux acceptance are pending.\n`,
    );
    const shrinkwrap =
      library === 'cli'
        ? await prepareCliShrinkwrap(stage, packages, output, foundation)
        : undefined;
    inputs.push({
      library,
      manifestSha256: sha256(readFileSync(join(source, 'package.json'))),
      files: inventory,
      adaptations,
      shrinkwrap,
      ...(library === 'server' ? { webUi } : {}),
    });
    auditDistributionDirectory(stage, stage, installedAs);
    const result = await runCommand(
      process.execPath,
      [
        npmCliPath(),
        'pack',
        '--ignore-scripts',
        '--json',
        '--pack-destination',
        output,
        '--userconfig',
        publicConfig,
        '--loglevel=warn',
      ],
      {
        cwd: stage,
        env: isolatedEnvironment(),
        receipt: join(output, `pack-${library}.json`),
      },
    );
    if (result.exitCode !== 0)
      throw new Error(`npm pack failed for ${library}; see retained receipt`);
    const archive = JSON.parse(result.stdout)[0];
    if (
      archive.name !== packageName(library) ||
      archive.version !== versions[library] ||
      archive.bundled?.length
    )
      throw new Error('npm archive identity or bundle metadata differs');
    if (library === 'cli' && !archive.files.some((file) => file.path === 'npm-shrinkwrap.json'))
      throw new Error('CLI archive omitted its required dependency shrinkwrap');
    const bytes = readFileSync(join(output, archive.filename));
    const integrity = `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
    if (integrity !== archive.integrity) throw new Error('npm archive integrity differs');
    packages.push({
      library,
      name: manifest.name,
      version: manifest.version,
      filename: archive.filename,
      stagedDirectory: relative(output, stage).replaceAll('\\', '/'),
      size: bytes.length,
      sha256: sha256(bytes),
      integrity,
      shasum: archive.shasum,
      manifest,
      files: archive.files,
    });
  }
  const inputBytes = Buffer.from(JSON.stringify(inputs, null, 2) + '\n');
  writeFileSync(join(output, 'input-inventory.json'), inputBytes);
  const manifest = {
    schemaVersion: 1,
    source: { commit: options['source-commit'], foundation, inventorySha256: sha256(inputBytes) },
    packageName: packageName('cli'),
    version: versions.cli,
    foundationVersion: sourceVersions.server,
    tag,
    bins: ['lyre', 'lyre-foundation', 'amble-foundation', 'paseo'],
    publishOrder: packages.map((item) => item.name),
    packages,
    durationSeconds: (Date.now() - start) / 1000,
  };
  writeFileSync(join(output, 'npm-cli-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const result = await prepareCliDistribution(
      readArguments(process.argv.slice(2), [
        'foundation',
        'output',
        'source-commit',
        'legal',
        'release-version',
      ]),
    );
    console.log(
      JSON.stringify({
        packageName: result.packageName,
        version: result.version,
        tag: result.tag,
        publishOrder: result.publishOrder,
        durationSeconds: result.durationSeconds,
      }),
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
