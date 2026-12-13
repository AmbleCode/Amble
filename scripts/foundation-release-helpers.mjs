import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFile, lstat, readFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import reviewedPublicTree from './release-public-tree.json' with { type: 'json' };
import { windowsInstallerName } from './foundation-desktop-updates.mjs';

// Shared signing/release helpers for the foundation packaging scripts. Formerly
// `release-desktop.mjs`; renamed once the legacy Windows release CLI
// (`release:desktop`) was removed with the legacy app in legacy-retirement
// Phase 7. These exports remain because foundation packaging consumes them.

export const releaseRepository = 'AmbleCode/amble-releases';
const root = fileURLToPath(new URL('../', import.meta.url));

export function parseReleaseArguments(args, currentVersion) {
  const options = {
    version: currentVersion,
    publish: false,
    dryRun: false,
    unsigned: false,
    installer: undefined,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--') continue;
    if (arg === '--publish') options.publish = true;
    else if (arg === '--latest') options.latest = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--unsigned') options.unsigned = true;
    else if (arg === '--version' || arg === '--installer') {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new Error(`${arg} requires a value.`);
      options[arg.slice(2)] = value;
    } else
      throw new Error(
        `Unknown argument. Use --version, --installer, --unsigned, --dry-run, --publish or --latest.`,
      );
  }
  if (!/^\d+\.\d+\.\d+$/.test(options.version) || options.version !== currentVersion) {
    throw new Error('Release version must match the current desktop version (stable X.Y.Z).');
  }
  if (options.publish && options.dryRun)
    throw new Error('Choose --dry-run or --publish, not both.');
  const expectedName = windowsInstallerName(options.version);
  options.installer = resolve(options.installer ?? join(root, 'release', expectedName));
  if (basename(options.installer) !== expectedName) {
    throw new Error(`Expected installer filename: ${expectedName}`);
  }
  return options;
}

// A PowerShell 7 caller exports its own module path, and Windows PowerShell then cannot load
// its built-in modules. Without the variable it rebuilds its default.
export function windowsPowerShellEnvironment(env) {
  return Object.fromEntries(
    Object.entries(env).filter(([name]) => name.toLowerCase() !== 'psmodulepath'),
  );
}

function run(program, args, options = {}) {
  const result = spawnSync(program, args, {
    encoding: 'utf8',
    windowsHide: true,
    shell: false,
    ...options,
    ...(program === 'powershell.exe'
      ? { env: windowsPowerShellEnvironment(options.env ?? process.env) }
      : {}),
  });
  if (result.error || result.status !== 0) {
    // Do not echo subprocess output: it may include account details or credential-bearing URLs.
    throw new Error(
      `${program} failed. Check authentication, permissions, signing configuration, and whether this release already exists.`,
    );
  }
  return result.stdout.trim();
}

export function assertWindowsSignatureStatus(status, subject, expectedSubject) {
  const safeStatus = /^[A-Za-z]+$/.test(status ?? '') ? status : 'Unrecognized';
  if (status !== 'Valid') {
    throw new Error(`Expected a valid Authenticode signature; status was ${safeStatus}.`);
  }
  if (subject !== expectedSubject) {
    throw new Error('Authenticode signer differs from the expected certificate subject.');
  }
}

export function verifyWindowsSignature(file, expectedSubject) {
  if (process.platform !== 'win32')
    throw new Error('Run this Windows installer command on Windows.');
  if (!expectedSubject || !expectedSubject.startsWith('CN=')) {
    throw new Error(
      'Set AMBLE_WINDOWS_SIGNER_SUBJECT to the exact expected signing certificate Subject.',
    );
  }
  const receipt = run(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '$ErrorActionPreference = "Stop"; $signature = Get-AuthenticodeSignature -LiteralPath $env:AMBLE_RELEASE_AUDIT_FILE; [Console]::Out.Write((@{ status = $signature.Status.ToString(); subject = $signature.SignerCertificate.Subject } | ConvertTo-Json -Compress))',
    ],
    {
      env: {
        ...process.env,
        AMBLE_RELEASE_AUDIT_FILE: file,
      },
    },
  );
  const signature = JSON.parse(receipt);
  assertWindowsSignatureStatus(signature.status, signature.subject, expectedSubject);
}

export function verifyWindowsUnsigned(file) {
  if (process.platform !== 'win32')
    throw new Error('Run this Windows installer command on Windows.');
  const status = run(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '$ErrorActionPreference = "Stop"; $signature = Get-AuthenticodeSignature -LiteralPath $env:AMBLE_RELEASE_AUDIT_FILE; [Console]::Out.Write($signature.Status.ToString())',
    ],
    { env: { ...process.env, AMBLE_RELEASE_AUDIT_FILE: file } },
  );
  assertWindowsUnsignedStatus(status);
}

/** The name Windows shows in Task Manager, Startup apps and UAC prompts. */
export const WINDOWS_PRODUCT_DISPLAY_NAME = 'Amble';

export function assertWindowsProductName(info) {
  for (const key of ['FileDescription', 'ProductName']) {
    if (info?.[key] !== WINDOWS_PRODUCT_DISPLAY_NAME)
      throw new Error(
        `Windows executable ${key} must be "${WINDOWS_PRODUCT_DISPLAY_NAME}", not a legacy product name.`,
      );
  }
}

export function windowsExecutableProductInfo(file) {
  if (process.platform !== 'win32')
    throw new Error('Run this Windows installer command on Windows.');
  const output = run(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '$ErrorActionPreference = "Stop"; $v = (Get-Item -LiteralPath $env:AMBLE_RELEASE_AUDIT_FILE).VersionInfo; [Console]::Out.Write((@{ FileDescription = $v.FileDescription; ProductName = $v.ProductName } | ConvertTo-Json -Compress))',
    ],
    { env: { ...process.env, AMBLE_RELEASE_AUDIT_FILE: file } },
  );
  return JSON.parse(output);
}

export function verifyWindowsProductName(file) {
  assertWindowsProductName(windowsExecutableProductInfo(file));
}

export function assertWindowsUnsignedStatus(status) {
  if (status === 'NotSigned') return;
  const safeStatus = /^[A-Za-z]+$/.test(status) ? status : 'Unrecognized';
  throw new Error(`Expected an unsigned Windows artifact; Authenticode status was ${safeStatus}.`);
}

export async function stageInstaller(
  options,
  stage,
  verify = verifyWindowsSignature,
  verifyUnsigned = verifyWindowsUnsigned,
) {
  const installerName = basename(options.installer);
  const match = /^Amble-Setup-((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))-x64\.exe$/.exec(
    installerName,
  );
  if (
    !match ||
    match[0] !== installerName ||
    (options.version !== undefined && options.version !== match[1])
  ) {
    throw new Error('Expected one versioned Windows x64 installer matching the release.');
  }
  const stat = await lstat(options.installer);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 64 || stat.size >= 2 * 1024 ** 3) {
    throw new Error(
      'Installer must be a regular file under 2 GiB; links and empty files are rejected.',
    );
  }
  const destination = join(stage, 'Amble-Setup.exe');
  await copyFile(options.installer, destination);
  const bytes = await readFile(destination);
  const peOffset = bytes.readUInt32LE(60);
  if (
    bytes.toString('ascii', 0, 2) !== 'MZ' ||
    peOffset > bytes.length - 4 ||
    bytes.toString('ascii', peOffset, peOffset + 4) !== 'PE\0\0'
  ) {
    throw new Error('The selected file is not a Windows executable.');
  }
  if (options.unsigned) await verifyUnsigned(destination);
  else await verify(destination, process.env.AMBLE_WINDOWS_SIGNER_SUBJECT);
  const digest = createHash('sha256').update(bytes).digest('hex');
  // The digest stays in the caller's private receipt, outside public uploads.
  return { files: [destination], digest };
}

export function assertPublicReleaseRepository(metadata, tree) {
  if (metadata.nameWithOwner !== releaseRepository || metadata.isPrivate !== false) {
    throw new Error('Release destination must be the approved public installers-only repository.');
  }
  const expected = new Map(reviewedPublicTree.tree.map((entry) => [entry.path, entry]));
  const seen = new Set();
  const matches =
    tree?.truncated === false &&
    tree.sha === reviewedPublicTree.reviewedPublicCommit &&
    Array.isArray(tree.tree) &&
    tree.tree.length === expected.size &&
    tree.tree.every((entry) => {
      const reviewed = expected.get(entry.path);
      if (!reviewed || seen.has(entry.path)) return false;
      seen.add(entry.path);
      return ['mode', 'type', 'sha', 'size'].every((key) => entry[key] === reviewed[key]);
    });
  if (!matches) {
    throw new Error(
      'Public repository differs from its reviewed documentation/image inventory. Audit it before creating a release.',
    );
  }
}

export function releaseArguments(options, files) {
  windowsInstallerName(options.version);
  if (files.length !== 1 || basename(files[0]) !== 'Amble-Setup.exe') {
    throw new Error('Publish only the stable Windows installer.');
  }
  return [
    'release',
    'create',
    `v${options.version}`,
    ...files,
    '--repo',
    releaseRepository,
    '--target',
    'main',
    '--title',
    `Amble ${options.version} for Windows${options.unsigned ? ' (unsigned)' : ''}`,
    '--notes-file',
    join(root, 'docs', 'releases', 'notes', `${options.version}.md`),
    ...(options.publish
      ? options.latest
        ? ['--latest']
        : ['--prerelease', '--latest=false']
      : ['--draft']),
  ];
}
