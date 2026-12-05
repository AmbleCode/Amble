'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { execFileSync, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const {
  assert,
  assertEdition,
  forbiddenPath,
  forbiddenCode,
  sha256,
  normalized,
  mainEntitlements,
  childEntitlements,
} = require('./policy.cjs');

function inspectEntries(entries) {
  const findings = [];
  for (const entry of entries) {
    if (forbiddenPath(entry.path))
      findings.push({ path: entry.path, code: 'MAS_FORBIDDEN_PAYLOAD' });
    const bytes = entry.read();
    // Native code is inspected even when renamed. Legal text also appears in
    // renderer JavaScript strings, so mentions in prose/JS are not API evidence.
    // The separate legal/secret/source-protection checks still cover those files.
    if (isMachO(bytes) || /\.(?:node|dylib|so|m|mm|c|cc|cpp|h|hpp|swift)$/i.test(entry.path)) {
      for (const symbol of forbiddenCode(bytes))
        findings.push({ path: entry.path, code: 'MAS_FORBIDDEN_CODE', symbol });
    }
  }
  return findings;
}

function assertLegalResources(resources, source) {
  const expected = fs.readdirSync(source).sort();
  assert(
    JSON.stringify(fs.readdirSync(path.join(resources, 'legal')).sort()) ===
      JSON.stringify(expected),
    'MAS_LEGAL_INVENTORY_MISMATCH',
  );
  for (const name of expected) {
    const original = path.join(source, name);
    const packaged = path.join(resources, 'legal', name);
    assert(
      fs.lstatSync(original).isFile() &&
        fs.lstatSync(packaged).isFile() &&
        !fs.lstatSync(packaged).isSymbolicLink() &&
        sha256(fs.readFileSync(original)) === sha256(fs.readFileSync(packaged)),
      'MAS_LEGAL_CONTENT_MISMATCH',
    );
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(resources, 'legal/manifest.json'), 'utf8'));
  assert(
    manifest.schemaVersion === 1 &&
      manifest.coverage === 'identified-components-only' &&
      Array.isArray(manifest.files),
    'MAS_LEGAL_MANIFEST_INVALID',
  );
  for (const entry of manifest.files) {
    assert(
      typeof entry.file === 'string' &&
        entry.file === path.basename(entry.file) &&
        expected.includes(entry.file) &&
        typeof entry.source === 'string',
      'MAS_LEGAL_MANIFEST_INVALID',
    );
    const bytes = fs.readFileSync(path.join(resources, 'legal', entry.file));
    assert(
      bytes.length === entry.bytes && sha256(bytes) === entry.sha256,
      'MAS_LEGAL_MANIFEST_MISMATCH',
    );
  }
  assert(
    expected.every(
      (name) => name === 'manifest.json' || manifest.files.some((entry) => entry.file === name),
    ),
    'MAS_LEGAL_MANIFEST_INCOMPLETE',
  );
}

function assertSignedEntitlements(value, { child = false, development = false, teamId, appId }) {
  const expected = child ? childEntitlements : mainEntitlements;
  assert(
    expected.every((key) => value[key] === true),
    'MAS_SIGNED_SANDBOX_ENTITLEMENTS_MISSING',
  );
  for (const [key, item] of Object.entries(value)) {
    if (!key.startsWith('com.apple.security.')) continue;
    if (expected.includes(key)) continue;
    if (key === 'com.apple.security.get-task-allow' && !child && development && item === true)
      continue;
    if (
      !child &&
      key === 'com.apple.security.application-groups' &&
      Array.isArray(item) &&
      item.length === 1 &&
      item[0] === `${teamId}.${appId}`
    )
      continue;
    throw new Error('MAS_SIGNED_ENTITLEMENT_UNREVIEWED');
  }
  assert(
    value['get-task-allow'] !== true || (development && !child),
    'MAS_DISTRIBUTION_DEBUG_ENTITLEMENT_DENIED',
  );
  if (!child)
    assert(
      Array.isArray(value['com.apple.security.application-groups']) &&
        value['com.apple.security.application-groups'].length === 1 &&
        value['com.apple.security.application-groups'][0] === `${teamId}.${appId}`,
      'MAS_APPLICATION_GROUP_REQUIRED',
    );
  assert(!value['com.apple.private.security.no-sandbox'], 'MAS_SANDBOX_ESCAPE_ENTITLEMENT_DENIED');
}

function isMachO(bytes) {
  return (
    bytes.length >= 4 &&
    [
      'feedface',
      'cefaedfe',
      'feedfacf',
      'cffaedfe',
      'cafebabe',
      'bebafeca',
      'cafebabf',
      'bfbafeca',
    ].includes(bytes.subarray(0, 4).toString('hex'))
  );
}

function isMachOExecutable(bytes) {
  if (!isMachO(bytes) || bytes.length < 16) return false;
  const magic = bytes.subarray(0, 4).toString('hex');
  if (['feedface', 'feedfacf'].includes(magic)) return bytes.readUInt32BE(12) === 2;
  if (['cefaedfe', 'cffaedfe'].includes(magic)) return bytes.readUInt32LE(12) === 2;
  const little = ['bebafeca', 'bfbafeca'].includes(magic);
  const wide = ['cafebabf', 'bfbafeca'].includes(magic);
  const read32 = (offset) => (little ? bytes.readUInt32LE(offset) : bytes.readUInt32BE(offset));
  const count = read32(4);
  assert(
    count > 0 && count <= 16 && bytes.length >= 8 + count * (wide ? 32 : 20),
    'MAS_MACHO_FAT_HEADER_INVALID',
  );
  let executable = false;
  for (let index = 0; index < count; index++) {
    const entry = 8 + index * (wide ? 32 : 20);
    const offset = wide
      ? Number(little ? bytes.readBigUInt64LE(entry + 8) : bytes.readBigUInt64BE(entry + 8))
      : read32(entry + 8);
    assert(
      Number.isSafeInteger(offset) &&
        offset >= 8 + count * (wide ? 32 : 20) &&
        offset < bytes.length,
      'MAS_MACHO_FAT_OFFSET_INVALID',
    );
    const slice = bytes.subarray(offset);
    // Fat members must be thin to bound recursion on malicious headers.
    assert(
      ['feedface', 'feedfacf', 'cefaedfe', 'cffaedfe'].includes(
        slice.subarray(0, 4).toString('hex'),
      ),
      'MAS_MACHO_FAT_SLICE_INVALID',
    );
    executable = isMachOExecutable(slice) || executable;
  }
  return executable;
}

async function auditPayload(
  app,
  {
    signed = false,
    development = false,
    teamId,
    appId = 'net.lyrestudio.lyre.mas-host',
    run = execFileSync,
  } = {},
) {
  const repo = path.resolve(__dirname, '../..');
  const desktopRequire = createRequire(path.join(repo, 'app/packages/desktop/package.json'));
  const asar = desktopRequire('@electron/asar');
  const { inventoryMacosPayload, auditMacosPayload } = await import(
    pathToFileURL(path.join(repo, 'scripts/audit-foundation-macos-payload.mjs')).href
  );
  const inventory = inventoryMacosPayload(app);
  const resources = path.join(app, 'Contents/Resources');
  assertEdition(JSON.parse(fs.readFileSync(path.join(resources, 'amble-edition.json'), 'utf8')));
  const archive = path.join(resources, 'app.asar');
  const metadata = JSON.parse(asar.extractFile(archive, 'package.json').toString('utf8'));
  assert(
    metadata.ambleEdition === 'mac-app-store-host' &&
      ['ambleMacUpdates', 'ambleWindowsUpdates', 'ambleLinuxUpdates'].every(
        (key) => metadata[key] === false,
      ),
    'MAS_PACKAGED_METADATA_INVALID',
  );
  const addon = path.join(resources, 'mas-host/amble-bookmarks.node');
  assert(
    fs.lstatSync(addon).isFile() &&
      !fs.lstatSync(addon).isSymbolicLink() &&
      isMachO(fs.readFileSync(addon)),
    'MAS_BOOKMARK_ADDON_INVALID',
  );
  const entries = inventory.files
    .filter((entry) => !entry.path.endsWith('.asar'))
    .map((entry) => ({
      path: entry.path,
      read: () => fs.readFileSync(path.join(app, entry.path)),
    }));
  for (const entry of inventory.files.filter((file) => file.path.endsWith('.asar'))) {
    const fullArchive = path.join(app, entry.path);
    for (const item of asar.listPackage(fullArchive)) {
      const name = normalized(item);
      const info = asar.statFile(fullArchive, name, false);
      assert(!('link' in info), 'MAS_ARCHIVE_LINK_DENIED');
      if (!('files' in info))
        entries.push({
          path: `${entry.path}/${name}`,
          read: () => asar.extractFile(fullArchive, name),
        });
    }
  }
  const findings = inspectEntries(entries);
  assert(findings.length === 0, `MAS_PAYLOAD_AUDIT_FAILED: ${JSON.stringify(findings)}`);
  assertLegalResources(resources, path.join(repo, 'app/packages/app/assets/legal'));
  // These are the same safe gates as direct distribution. Do not invoke its
  // hooks: they build unsupported helpers, require a download descriptor and
  // change direct-distribution installer resources.
  const { scanArchiveEntries } = require('../lib/packaged-personal-data.cjs');
  const personal = scanArchiveEntries(archive, asar);
  assert(personal.length === 0, `MAS_PERSONAL_DATA_AUDIT_FAILED: ${JSON.stringify(personal)}`);
  require('../lib/native-speech-license.cjs').assertNativeSpeechPayload(resources, asar);
  const protectedPayload = await desktopRequire(
    './scripts/source-protection/index.cjs',
  ).verifyProtectedPayload(resources);
  const requireAccountConfig =
    (process.env.AMBLE_REQUIRE_ACCOUNT_CONFIG ?? process.env.LYRE_REQUIRE_ACCOUNT_CONFIG) === '1';
  const expectedAccountConfig = requireAccountConfig
    ? desktopRequire('./scripts/build-account-public-config.cjs').publicAccountConfig(process.env)
    : null;
  assert(
    !requireAccountConfig || expectedAccountConfig !== null,
    'MAS_ACCOUNT_CONFIG_EXPECTED_PROJECT_MISSING',
  );
  // Invoke only the existing exported, read-only guard, not its packaging hook.
  desktopRequire('./scripts/after-pack.js').verifyEmbeddedAccountConfig(archive, {
    required: requireAccountConfig,
    expected: expectedAccountConfig,
    reader: asar,
  });
  const fullPayload = auditMacosPayload(app);
  assert(
    fullPayload.passed,
    `MAS_SHARED_PAYLOAD_AUDIT_FAILED: ${JSON.stringify(fullPayload.findings)}`,
  );
  if (signed) {
    assert(
      process.platform === 'darwin' && /^[A-Z0-9]{10}$/.test(teamId ?? ''),
      'MAS_NATIVE_SIGNATURE_CHECK_REQUIRED',
    );
    require('./preflight.cjs').checkProfile(path.join(app, 'Contents/embedded.provisionprofile'), {
      appId,
      teamId,
      development,
      run,
    });
    const team = run(
      '/usr/bin/plutil',
      ['-extract', 'ElectronTeamID', 'raw', '-o', '-', path.join(app, 'Contents/Info.plist')],
      { encoding: 'utf8' },
    );
    assert(team.trim() === teamId, 'MAS_ELECTRON_TEAM_ID_REQUIRED');
    run('/usr/bin/codesign', ['--verify', '--deep', '--strict', '--verbose=2', app], {
      stdio: 'pipe',
    });
    const executables = new Set([app]);
    for (const entry of inventory.files) {
      const full = path.join(app, entry.path);
      const bytes = fs.readFileSync(full);
      if (isMachO(bytes)) {
        run('/usr/bin/codesign', ['--verify', '--strict', full], { stdio: 'pipe' });
        const details = spawnSync('/usr/bin/codesign', ['-d', '--verbose=4', full], {
          encoding: 'utf8',
          maxBuffer: 1024 ** 2,
        });
        assert(
          details.status === 0 &&
            `${details.stdout}\n${details.stderr}`
              .split(/\r?\n/)
              .includes(`TeamIdentifier=${teamId}`),
          'MAS_NESTED_SIGNING_TEAM_MISMATCH',
        );
        if (isMachOExecutable(bytes)) executables.add(full);
      }
      if (
        /\/Contents\/MacOS\/[^/]+$/.test(`/${entry.path}`) ||
        /^Contents\/MacOS\/[^/]+$/.test(entry.path)
      )
        executables.add(full);
    }
    for (const executable of executables) {
      const xml = run('/usr/bin/codesign', ['-d', '--entitlements', ':-', executable], {
        encoding: 'utf8',
        maxBuffer: 1024 ** 2,
      });
      const entitlements = JSON.parse(
        run('/usr/bin/plutil', ['-convert', 'json', '-o', '-', '-'], {
          input: xml,
          encoding: 'utf8',
          maxBuffer: 1024 ** 2,
        }),
      );
      assertSignedEntitlements(entitlements, {
        child:
          executable !== app && !executable.startsWith(path.join(app, 'Contents/MacOS') + path.sep),
        development,
        teamId,
        appId,
      });
      if (executable === app)
        assert(
          entitlements['com.apple.developer.team-identifier'] === teamId &&
            (entitlements['com.apple.application-identifier'] ??
              entitlements['application-identifier']) === `${teamId}.${appId}`,
          'MAS_SIGNING_TEAM_MISMATCH',
        );
    }
  }
  return {
    schemaVersion: 1,
    status: signed ? 'signed-payload-audited' : 'unsigned-payload-audited',
    files: inventory.files.length,
    protectedFiles: protectedPayload.files,
    filesSha256: sha256(JSON.stringify(inventory.files)),
  };
}

module.exports = {
  inspectEntries,
  assertLegalResources,
  assertSignedEntitlements,
  isMachO,
  isMachOExecutable,
  auditPayload,
};

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length < 1 || args.length > 2 || (args[1] && args[1] !== '--signed')) {
    process.stderr.write('MAS_USAGE: node scripts/mas/audit-payload.cjs APP.app [--signed]\n');
    process.exitCode = 1;
  } else
    auditPayload(path.resolve(args[0]), {
      signed: args[1] === '--signed',
      teamId: process.env.AMBLE_MAS_TEAM_ID ?? process.env.LYRE_MAS_TEAM_ID,
    })
      .then((result) => process.stdout.write(`${JSON.stringify(result, null, 2)}\n`))
      .catch((error) => {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
      });
}
