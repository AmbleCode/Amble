import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { forbiddenPackagePath, sensitiveTextKinds } from './check-desktop-package.mjs';
import { auditIosAgeAssurance, inspectIosAgeAssurance } from './lib/apple-age-assurance.mjs';

// The root profile is part of Apple's signed iOS format. Accept it only after
// the distribution verifier checks this app against the expected signing inputs.
// Desktop payloads and every other profile path retain the shared denylist.
export function verifyIosDistribution(app, { settingsDirectory, version }) {
  assert.ok(typeof settingsDirectory === 'string' && settingsDirectory.length > 0);
  assert.match(version, /^\d+\.\d+\.\d+$/);
  const helper = fileURLToPath(new URL('./apple-signing.py', import.meta.url));
  const result = execFileSync(
    'python3',
    [
      '-c',
      'import json,runpy,sys; from pathlib import Path; m=runpy.run_path(sys.argv[1]); print(json.dumps(m["verify_app"](Path(sys.argv[2]),Path(sys.argv[3]),sys.argv[4])))',
      helper,
      app,
      settingsDirectory,
      version,
    ],
    {
      encoding: 'utf8',
      timeout: 60_000,
      maxBuffer: 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  return JSON.parse(result);
}

export const iosUsageDescriptions = {
  // Xcode expands PRODUCT_NAME while compiling Info.plist. Audit the production
  // app's final permission text, rather than its unexpanded Expo template.
  NSCameraUsageDescription:
    'Allow Amble to use your camera for pairing QR codes, photos and videos you take to send, and app previews you explicitly approve.',
  NSMicrophoneUsageDescription:
    'Allow Amble to use your microphone for voice input, videos you record to send, and app previews you explicitly approve.',
  NSLocalNetworkUsageDescription:
    'Amble uses your local network to connect to your computer and, when you allow it, to wake that computer.',
};

function forbiddenIosToolchainArtifact(relative) {
  const normalized = relative.replaceAll('\\', '/');
  const segments = normalized.split('/');
  const basename = segments.at(-1).toLowerCase();
  const inRubyOrFastlaneTree = segments.some((segment) =>
    /^(?:fastlane|ruby(?:\.framework)?|rubygems|\.bundle)$/i.test(segment),
  );
  const inVendoredBundle = segments.some(
    (segment, index) =>
      segment.toLowerCase() === 'vendor' && segments[index + 1]?.toLowerCase() === 'bundle',
  );
  return (
    inRubyOrFastlaneTree ||
    inVendoredBundle ||
    /(?:^|\/)Gemfile(?:\.lock)?$/i.test(normalized) ||
    /(?:^|\/)(?:\.ruby-version|\.ruby-gemset)$/i.test(normalized) ||
    /\.(?:rb|gem|gemspec)$/i.test(basename) ||
    /^(?:ruby(?:\d+(?:\.\d+)*)?|fastlane|gem|bundle)(?:\.exe)?$/i.test(basename) ||
    /^libruby(?:[._-].*)?$/i.test(basename)
  );
}

function readIosInfoPlist(path) {
  const source =
    'import json,plistlib,sys; print(json.dumps(plistlib.loads(open(sys.argv[1], "rb").read())))';
  const output = execFileSync('python3', ['-c', source, path], {
    encoding: 'utf8',
    timeout: 10_000,
    maxBuffer: 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return JSON.parse(output);
}

function auditIosPrivacyInputs(app, findings, readInfoPlist, inspectAgeAssurance) {
  const path = join(app, 'Info.plist');
  const stat = lstatSync(path);
  assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.size > 0 && stat.size < 2 * 1024 ** 2);
  const info = readInfoPlist(path);
  if (!info || typeof info !== 'object' || Array.isArray(info)) {
    findings.push({ path: 'Info.plist', category: 'invalid property-list structure' });
    return;
  }
  findings.push(...auditIosAgeAssurance(app, info, inspectAgeAssurance));
  for (const key of ['NSPhotoLibraryUsageDescription', 'NSPhotoLibraryAddUsageDescription']) {
    if (Object.hasOwn(info, key))
      findings.push({ path: 'Info.plist', category: 'unexpected photo-library usage description' });
  }
  for (const [key, expected] of Object.entries(iosUsageDescriptions)) {
    if (info[key] !== expected)
      findings.push({ path: 'Info.plist', category: `missing or mismatched ${key}` });
  }
  if (
    !Array.isArray(info.NSBonjourServices) ||
    info.NSBonjourServices.length !== 1 ||
    info.NSBonjourServices[0] !== '_originai._tcp'
  ) {
    findings.push({ path: 'Info.plist', category: 'missing or mismatched Bonjour service input' });
  }
  if (
    !info.NSAppTransportSecurity ||
    typeof info.NSAppTransportSecurity !== 'object' ||
    Array.isArray(info.NSAppTransportSecurity) ||
    info.NSAppTransportSecurity.NSAllowsLocalNetworking !== true
  ) {
    findings.push({
      path: 'Info.plist',
      category: 'missing local-network transport exception input',
    });
  }
}

function auditIosWatchPayload(app, findings, readInfoPlist, phoneInfo, required) {
  const root = join(app, 'Watch');
  if (!existsSync(root)) {
    if (required)
      findings.push({ path: 'Watch', category: 'missing watch app for the enabled watch lane' });
    return { required, present: false, apps: [] };
  }
  const stat = lstatSync(root);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    findings.push({ path: 'Watch', category: 'unexpected watch payload entry' });
    return { required, present: true, apps: [] };
  }
  const bundles = readdirSync(root).filter((name) => name.endsWith('.app'));
  if (bundles.length !== 1) {
    findings.push({ path: 'Watch', category: 'expected exactly one embedded watch app' });
    return { required, present: true, apps: [] };
  }
  const bundleName = bundles[0];
  const bundle = join(root, bundleName);
  const plistPath = join(bundle, 'Info.plist');
  const plistStat = lstatSync(plistPath);
  assert.ok(plistStat.isFile() && !plistStat.isSymbolicLink());
  assert.ok(plistStat.size > 0 && plistStat.size < 1024 ** 2);
  const info = readInfoPlist(plistPath);
  if (!info || typeof info !== 'object' || Array.isArray(info)) {
    findings.push({
      path: `Watch/${bundleName}/Info.plist`,
      category: 'invalid property-list structure',
    });
    return { required, present: true, apps: [] };
  }
  const relative = `Watch/${bundleName}`;
  const companion = info.WKCompanionAppBundleIdentifier;
  if (companion !== phoneInfo.CFBundleIdentifier)
    findings.push({
      path: `${relative}/Info.plist`,
      category: 'watch companion App ID does not match the phone app',
    });
  if (info.WKApplication !== true && info.WKWatchKitApp !== true)
    findings.push({
      path: `${relative}/Info.plist`,
      category: 'watch app is neither WKApplication nor WKWatchKitApp',
    });
  const families = Array.isArray(info.UIDeviceFamily) ? info.UIDeviceFamily : [info.UIDeviceFamily];
  if (!families.includes(4))
    findings.push({
      path: `${relative}/Info.plist`,
      category: 'watch UIDeviceFamily must include 4',
    });
  if (typeof info.MinimumOSVersion !== 'string' || !/^\d+(?:\.\d+)*$/.test(info.MinimumOSVersion))
    findings.push({ path: `${relative}/Info.plist`, category: 'missing watch MinimumOSVersion' });
  for (const key of ['CFBundleShortVersionString', 'CFBundleVersion']) {
    if (info[key] !== phoneInfo[key])
      findings.push({
        path: `${relative}/Info.plist`,
        category: `watch ${key} does not match the phone app`,
      });
  }
  const background = info.UIBackgroundModes;
  if (Array.isArray(background) && background.includes('audio'))
    findings.push({
      path: `${relative}/Info.plist`,
      category: 'watch app declares audio background mode',
    });

  const extensions = [];
  const plugins = join(bundle, 'PlugIns');
  if (existsSync(plugins)) {
    for (const name of readdirSync(plugins)) {
      if (!name.endsWith('.appex')) continue;
      const extensionInfo = readInfoPlist(join(plugins, name, 'Info.plist'));
      extensions.push({ bundle: name, info: extensionInfo });
      for (const key of ['CFBundleShortVersionString', 'CFBundleVersion']) {
        if (extensionInfo?.[key] !== phoneInfo[key])
          findings.push({
            path: `${relative}/PlugIns/${name}/Info.plist`,
            category: `watch extension ${key} does not match the phone app`,
          });
      }
    }
  }
  return {
    required,
    present: true,
    apps: [
      {
        bundle: bundleName,
        bundleId: info.CFBundleIdentifier,
        version: info.CFBundleShortVersionString,
        build: info.CFBundleVersion,
        minimumOSVersion: info.MinimumOSVersion,
        uidDeviceFamily: families,
        extensions: extensions.map(({ bundle, info: extensionInfo }) => ({
          bundle,
          bundleId: extensionInfo?.CFBundleIdentifier,
          version: extensionInfo?.CFBundleShortVersionString,
          build: extensionInfo?.CFBundleVersion,
        })),
      },
    ],
  };
}

export function auditIosPayload(
  app,
  legalSource,
  {
    signing,
    watch = false,
    verifySigning = verifyIosDistribution,
    readInfoPlist = readIosInfoPlist,
    inspectAgeAssurance = inspectIosAgeAssurance,
  } = {},
) {
  const findings = [];
  let files = 0;
  let embeddedProfileSha256;
  let signingReport;
  const digest = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
  if (signing) {
    const profile = join(app, 'embedded.mobileprovision');
    const stat = lstatSync(profile);
    assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.size < 4 * 1024 ** 2);
    embeddedProfileSha256 = digest(profile);
    signingReport = verifySigning(app, signing);
    assert.equal(signingReport.passed, true, 'Distribution signature verification failed.');
    assert.equal(digest(profile), embeddedProfileSha256, 'Profile changed during verification.');
    for (const category of sensitiveTextKinds(readFileSync(profile, 'utf8')))
      findings.push({ path: 'embedded.mobileprovision', category });
  }
  function walk(directory, prefix = '') {
    for (const name of readdirSync(directory)) {
      const relative = prefix + name;
      const path = join(directory, name);
      const stat = lstatSync(path);
      if (!stat.isDirectory() && forbiddenIosToolchainArtifact(relative)) {
        findings.push({ path: relative, category: 'excluded Ruby/Fastlane toolchain payload' });
      }
      if (stat.isSymbolicLink()) {
        findings.push({ path: relative, category: 'unexpected filesystem link' });
      } else if (stat.isDirectory()) {
        walk(path, relative + '/');
      } else if (stat.isFile()) {
        files++;
        const verifiedProfile =
          relative === 'embedded.mobileprovision' &&
          embeddedProfileSha256 !== undefined &&
          digest(path) === embeddedProfileSha256;
        // An embedded watch app and its extension each carry their own profile; they
        // are Apple's signed output, not a stray artifact. Their signatures are
        // verified separately from the phone profile.
        const watchProfile =
          /^Watch\/[^/]+\.app\/(?:PlugIns\/[^/]+\.appex\/)?embedded\.mobileprovision$/.test(
            relative,
          );
        // So does an app extension embedded in the phone app (Share-in, home screen widgets).
        // verifyIosDistribution checks the widgets profile when that lane is on.
        const extensionProfile = /^PlugIns\/[^/]+\.appex\/embedded\.mobileprovision$/.test(relative);
        if (
          (!verifiedProfile && !watchProfile && !extensionProfile && forbiddenPackagePath(relative)) ||
          /\.(?:tsx?|mts|cts)$/.test(relative)
        ) {
          findings.push({ path: relative, category: 'excluded source or artifact' });
        }
        if (/\.(?:bundle|js|json|html|txt|xml|ya?ml|md)$/.test(relative)) {
          assert.ok(stat.size < 128 * 1024 ** 2, 'Payload exceeds text inspection bound.');
          const text = readFileSync(path, 'utf8');
          for (const category of sensitiveTextKinds(text))
            findings.push({ path: relative, category });
          if (/sourceMappingURL\s*=\s*data:/i.test(text))
            findings.push({ path: relative, category: 'inline source map' });
        }
      } else {
        findings.push({ path: relative, category: 'unsupported entry' });
      }
    }
  }
  assert.ok(lstatSync(app).isDirectory() && !lstatSync(app).isSymbolicLink());
  auditIosPrivacyInputs(app, findings, readInfoPlist, inspectAgeAssurance);
  // Validate an embedded watch app whenever one is present, and require it when the
  // watch lane generated the project. Apple rejects a companion whose version or
  // build differs from the phone app.
  const watchReport =
    watch || existsSync(join(app, 'Watch'))
      ? auditIosWatchPayload(
          app,
          findings,
          readInfoPlist,
          readInfoPlist(join(app, 'Info.plist')),
          watch,
        )
      : undefined;
  walk(app);
  const names = [
    'HeadTTS-English-LICENSE.txt',
    'CMUdict-NOTICE.txt',
    'PASEO-LICENSE.txt',
    'Orca-LICENSE.txt',
    'OpenDots-LICENSE.txt',
    'astro-LICENSE.txt',
    'expo-two-way-audio-LICENSE.txt',
    'DeskPad-LICENSE.txt',
    'manifest.json',
    'third-party-notices.txt',
    'third-party-notices.generated.txt',
  ].sort();
  assert.deepEqual(readdirSync(join(app, 'legal')).sort(), names);
  for (const name of names) {
    const path = join(app, 'legal', name);
    assert.ok(lstatSync(path).isFile() && !lstatSync(path).isSymbolicLink());
    assert.ok(
      readFileSync(path).equals(readFileSync(join(legalSource, name))),
      'Packaged legal bytes changed.',
    );
  }
  assert.ok(files > 0);
  return {
    passed: findings.length === 0,
    files,
    legalFiles: names.length,
    findings,
    privacyEvidence: {
      sourceInputs: 'compared with the pinned current production iOS input contract',
      aggregatePrivacyReport: 'unverified; no Xcode-generated archive privacy report was supplied',
    },
    ...(signingReport ? { signing: signingReport, embeddedProfileSha256 } : {}),
    ...(watchReport ? { watch: watchReport } : {}),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    assert.ok(process.argv.length === 4 || process.argv.length === 6);
    const signing =
      process.argv.length === 6
        ? { settingsDirectory: resolve(process.argv[4]), version: process.argv[5] }
        : undefined;
    const report = auditIosPayload(resolve(process.argv[2]), resolve(process.argv[3]), {
      signing,
      // The Apple archive recipe sets this switch when it generates the watch target;
      // an enabled lane must ship Watch/<app>.app with matching versions.
      watch: process.env.AMBLE_WATCH_COMPANION === '1',
    });
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.passed ? 0 : 1;
  } catch {
    console.error('iOS payload or exact legal-byte audit failed.');
    process.exitCode = 1;
  }
}
