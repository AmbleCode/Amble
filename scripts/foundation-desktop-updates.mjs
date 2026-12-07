import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  constants,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function windowsInstallerName(version) {
  assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  assert.equal(version.trim(), version, 'Release version must not contain whitespace.');
  return `Amble-Setup-${version}-x64.exe`;
}

export function linuxArtifactNames(version, prefix = 'Amble-') {
  return [
    `${prefix}x86_64.AppImage`,
    `${prefix}${version}-amd64.deb`,
    `${prefix}${version}-x86_64.rpm`,
    `${prefix}${version}-x64.tar.gz`,
  ];
}

export function linuxArtifactCandidates(version) {
  return [linuxArtifactNames(version, 'Amble-'), linuxArtifactNames(version, 'Amble-Foundation-')];
}

export function expectedDesktopAssets(version) {
  const installer = windowsInstallerName(version);
  return {
    windows: [installer, `Amble-Setup-${version}-x64.zip`],
    'macos/arm64': ['dmg', 'zip', 'dmg.blockmap', 'zip.blockmap'].map(
      (ext) => `Amble-${version}-arm64.${ext}`,
    ),
    'macos/x64': ['dmg', 'zip', 'dmg.blockmap', 'zip.blockmap'].map(
      (ext) => `Amble-${version}-x64.${ext}`,
    ),
    linux: linuxArtifactNames(version),
  };
}

// Keep the shipped URL working: the installer is published under its versioned name, which the
// update feed names, and again byte for byte under this stable one, as earlier releases did.
export const WINDOWS_INSTALLER_ALIAS = 'Amble-Setup.exe';

/** The one producer artifact the alias is allowed to copy: the Windows x64 NSIS installer. */
export function windowsInstallerAliasSource(version) {
  assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  return `Amble-Setup-${version}-x64.exe`;
}

/** Stable public filenames; private producer inventories remain version-bound. */
export function publishedDesktopAssetName(version, name) {
  const allowed = [
    ...Object.values(expectedDesktopAssets(version)).flat(),
    ...linuxArtifactCandidates(version).flat(),
  ];
  assert.ok(allowed.includes(name), 'DESKTOP_RELEASE_INVALID_ASSET: unknown producer artifact.');
  return name;
}

function directoryNames(directory) {
  const stat = lstatSync(directory);
  assert.ok(stat.isDirectory() && !stat.isSymbolicLink(), 'Expected a regular artifact directory.');
  return readdirSync(directory).sort();
}

function readArtifact(path) {
  const stat = lstatSync(path);
  assert.ok(
    stat.isFile() && !stat.isSymbolicLink() && stat.size > 0,
    'Expected a nonempty regular artifact.',
  );
  return readFileSync(path);
}

const digest = (bytes, algorithm = 'sha256') =>
  createHash(algorithm)
    .update(bytes)
    .digest(algorithm === 'sha512' ? 'base64' : 'hex');

const supportedPlatforms = ['windows', 'macos', 'linux'];

// Mac architectures are staged together by default. A release that has only
// one native Mac build (v0.1.8 shipped arm64 alone) must say so explicitly.
const macArchitectures = ['arm64', 'x64'];

export function selectedMacArchitectures(archs) {
  const selection = archs ?? macArchitectures;
  assert.ok(
    Array.isArray(selection) && selection.length > 0,
    'Expected at least one Mac architecture.',
  );
  assert.equal(
    new Set(selection).size,
    selection.length,
    'Duplicate Mac architectures are not allowed.',
  );
  for (const arch of selection)
    assert.ok(macArchitectures.includes(arch), `Unknown Mac architecture: ${arch}`);
  // Keep a stable x64-before-arm64 feed order regardless of the caller's order.
  return macArchitectures
    .slice()
    .reverse()
    .filter((arch) => selection.includes(arch))
    .reverse();
}

function selectedPlatforms(platforms) {
  const selection = platforms ?? supportedPlatforms;
  assert.ok(Array.isArray(selection) && selection.length > 0, 'Expected at least one platform.');
  assert.equal(new Set(selection).size, selection.length, 'Duplicate platforms are not allowed.');
  for (const platform of selection) {
    assert.ok(supportedPlatforms.includes(platform), `Unknown platform: ${platform}`);
  }
  return selection;
}

/** Exact public files, including checksums generated from public names and bytes. */
export function expectedPublicDesktopAssets(version, platforms, options = {}) {
  const groups = expectedDesktopAssets(version);
  if (options.linuxNames) groups.linux = options.linuxNames;
  const archs = selectedMacArchitectures(options.macArchs);
  return [
    ...selectedPlatforms(platforms).flatMap((platform) => {
      const binaries =
        platform === 'macos' ? archs.flatMap((arch) => groups[`macos/${arch}`]) : groups[platform];
      const feed =
        platform === 'macos'
          ? 'latest-mac.yml'
          : platform === 'linux'
            ? 'latest-linux.yml'
            : 'latest.yml';
      const alias = platform === 'windows' ? [WINDOWS_INSTALLER_ALIAS] : [];
      return [...binaries.map((name) => publishedDesktopAssetName(version, name)), ...alias, feed];
    }),
    'SHA256SUMS.txt',
  ];
}

/** Recheck the actual upload directory immediately before publication. */
export function assertDesktopUploadDirectory(directory, version, platforms, options = {}) {
  const actual = directoryNames(directory);
  const linuxStyles = options.linuxNames ? [options.linuxNames] : linuxArtifactCandidates(version);
  const expected = linuxStyles
    .map((linuxNames) =>
      expectedPublicDesktopAssets(version, platforms, { ...options, linuxNames }).sort(),
    )
    .find((candidate) => JSON.stringify(candidate) === JSON.stringify(actual));
  assert.ok(expected, 'Unexpected public desktop asset set.');
  for (const name of expected) {
    const stat = lstatSync(join(directory, name));
    assert.ok(
      stat.isFile() && !stat.isSymbolicLink() && stat.size > 0,
      'Expected a nonempty regular public artifact.',
    );
  }
  const checksums =
    expected
      .filter((name) => name !== 'SHA256SUMS.txt')
      .map((name) => `${digest(readArtifact(join(directory, name)))}  ${name}`)
      .sort()
      .join('\n') + '\n';
  assert.equal(
    readArtifact(join(directory, 'SHA256SUMS.txt')).toString('utf8'),
    checksums,
    'Public checksums differ from the exact staged asset set.',
  );
  return expected;
}

/** Only consumes successful signed-Mac / accepted other-platform workflow outputs.
 * Hash validation is not a replacement for the producing jobs' native acceptance.
 * No credentials, network, publishing, app installation or profile access here.
 */
export function stageDesktopUpdateRelease(
  input,
  output,
  version,
  now = new Date(),
  platforms,
  options = {},
) {
  const selected = selectedPlatforms(platforms);
  const macArchs = selectedMacArchitectures(options.macArchs);
  const groups = expectedDesktopAssets(version);
  const linuxNames = linuxArtifactCandidates(version).find((names) =>
    names.every((name) => existsSync(join(input, 'linux', name))),
  );
  if (selected.includes('linux')) assert.ok(linuxNames, 'Missing Linux artifacts.');
  if (linuxNames) groups.linux = linuxNames;
  assert.deepEqual(directoryNames(input), [...selected].sort());
  if (selected.includes('macos')) {
    assert.deepEqual(directoryNames(join(input, 'macos')), [...macArchs].sort());
  }
  const assets = [];
  for (const platform of selected) {
    const platformGroups =
      platform === 'macos' ? macArchs.map((arch) => `macos/${arch}`) : [platform];
    for (const group of platformGroups) {
      const names = groups[group];
      const directory = join(input, group);
      const checksumName = group === 'linux' ? 'SHA256SUMS-linux.txt' : 'SHA256SUMS.txt';
      assert.deepEqual(directoryNames(directory), [...names, checksumName].sort());
      const checksumLines = readArtifact(join(directory, checksumName))
        .toString('utf8')
        .trim()
        .split('\n');
      assert.equal(checksumLines.length, names.length, 'Incomplete or duplicate checksums.');
      const checksums = new Map();
      for (const line of checksumLines) {
        const match = /^([a-f0-9]{64}) {2}([A-Za-z0-9._-]+)$/.exec(line);
        assert.ok(match && names.includes(match[2]), 'Unexpected checksum entry.');
        assert.ok(!checksums.has(match[2]), 'Duplicate checksum entry.');
        checksums.set(match[2], match[1]);
      }
      for (const name of names) {
        const source = join(directory, name);
        const bytes = readArtifact(source);
        const sha256 = digest(bytes);
        assert.equal(sha256, checksums.get(name), 'Artifact differs from its producer checksum.');
        assets.push({
          source,
          name: publishedDesktopAssetName(version, name),
          sha256,
          sha512: digest(bytes, 'sha512'),
          size: bytes.length,
        });
      }
    }
  }
  if (selected.includes('windows')) {
    const installer = assets.find((asset) => asset.name === windowsInstallerAliasSource(version));
    assert.ok(installer);
    assets.push({ ...installer, name: WINDOWS_INSTALLER_ALIAS });
  }
  // The versioned installer and its stable copy are the only public executables.
  assert.deepEqual(
    assets.filter((asset) => asset.name.endsWith('.exe')).map((asset) => asset.name),
    selected.includes('windows')
      ? [windowsInstallerAliasSource(version), WINDOWS_INSTALLER_ALIAS]
      : [],
    'Expected the versioned Windows installer and its stable copy.',
  );
  const manifests = {};
  if (selected.includes('macos')) {
    // Intel first for older readers; modern MacUpdater selects arm64 on Apple Silicon,
    // including Rosetta. Both architectures must be present before this feed exists.
    // Zips are the update targets; the disk images follow, as the shipped feeds list them.
    const macFiles = ['zip', 'dmg'].flatMap((ext) =>
      macArchs
        .slice()
        .sort()
        .reverse()
        .map((arch) => {
          const asset = assets.find((item) => item.name === `Amble-${version}-${arch}.${ext}`);
          assert.ok(asset);
          return { url: asset.name, sha512: asset.sha512, size: asset.size };
        }),
    );
    manifests['latest-mac.yml'] = {
      version,
      files: macFiles,
      path: macFiles[0].url,
      sha512: macFiles[0].sha512,
      releaseDate: now.toISOString(),
    };
  }
  // Windows NsisUpdater resolves the "latest" channel to latest.yml and installs
  // the first .exe entry; the x64 NSIS installer is the release channel target.
  if (selected.includes('windows')) {
    const windowsAsset = assets.find((item) => item.name === windowsInstallerAliasSource(version));
    assert.ok(windowsAsset);
    manifests['latest.yml'] = {
      version,
      files: [{ url: windowsAsset.name, sha512: windowsAsset.sha512, size: windowsAsset.size }],
      path: windowsAsset.name,
      sha512: windowsAsset.sha512,
      releaseDate: now.toISOString(),
    };
  }
  // The x64 Linux updaters read latest-linux.yml and take the entry matching their package
  // type: AppImage, deb or rpm. The tar.gz is a manual download and is never referenced.
  if (selected.includes('linux')) {
    const linuxFiles = linuxNames.slice(0, 3).map((name) => {
      const asset = assets.find((item) => item.name === publishedDesktopAssetName(version, name));
      assert.ok(asset);
      return { url: asset.name, sha512: asset.sha512, size: asset.size };
    });
    manifests['latest-linux.yml'] = {
      version,
      files: linuxFiles,
      path: linuxFiles[0].url,
      sha512: linuxFiles[0].sha512,
      releaseDate: now.toISOString(),
    };
  }
  // Validate all inputs before creating a fresh output. Never overwrite prior releases.
  mkdirSync(output);
  for (const asset of assets) {
    const destination = join(output, asset.name);
    copyFileSync(asset.source, destination, constants.COPYFILE_EXCL);
    assert.equal(digest(readArtifact(destination)), asset.sha256, 'Staged artifact changed.');
  }
  const stagedManifests = [];
  // JSON is a YAML subset understood by electron-updater's YAML reader.
  for (const [name, manifest] of Object.entries(manifests)) {
    // The provider resolves these names inside the immutable v<version> release.
    // Keep both files[] and legacy path/sha512 for already-installed readers.
    // Every update target must be an accepted producer artifact under its
    // deterministic public name; arbitrary URLs are never introduced.
    for (const file of manifest.files) {
      assert.ok(
        assets.some((asset) => asset.name === file.url),
        'Unknown update target.',
      );
    }
    assert.equal(manifest.path, manifest.files[0].url);
    const metadata = `${JSON.stringify(manifest, null, 2)}\n`;
    writeFileSync(join(output, name), metadata, { flag: 'wx' });
    stagedManifests.push({ name, sha256: digest(metadata) });
  }
  // Producer receipts remain private; publish only a new checksum manifest of
  // the already accepted public names, copied bytes and generated feeds.
  writeFileSync(
    join(output, 'SHA256SUMS.txt'),
    [...assets, ...stagedManifests]
      .map((item) => `${item.sha256}  ${item.name}`)
      .sort()
      .join('\n') + '\n',
    { flag: 'wx' },
  );
  return assertDesktopUploadDirectory(output, version, selected, { macArchs });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [input, output, version, ...extra] = process.argv.slice(2);
  assert.ok(input && output && version, 'Use INPUT OUTPUT VERSION [--platforms PLATFORM,...].');
  assert.ok(
    extra.length === 0 || (extra.length === 2 && extra[0] === '--platforms'),
    'Use INPUT OUTPUT VERSION [--platforms PLATFORM,...].',
  );
  const platforms = extra.length ? extra[1].split(',') : undefined;
  const assets =
    input === '--verify-upload'
      ? assertDesktopUploadDirectory(resolve(output), version, platforms)
      : stageDesktopUpdateRelease(resolve(input), resolve(output), version, new Date(), platforms);
  console.log(JSON.stringify({ version, assets, publication: 'not performed' }));
}
