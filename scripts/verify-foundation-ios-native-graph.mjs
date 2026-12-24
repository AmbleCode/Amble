import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const requiredPods = [
  { name: 'ExpoClipboard', linkerFlag: '-l"ExpoClipboard"' },
  { name: 'react-native-keyboard-controller', linkerFlag: '-l"react-native-keyboard-controller"' },
  { name: 'AmbleAgeAssurance', linkerFlag: '-l"AmbleAgeAssurance"' },
  { name: 'AmbleLiveReply', linkerFlag: '-l"AmbleLiveReply"' },
  { name: 'AmbleUsageWidget', linkerFlag: '-l"AmbleUsageWidget"' },
];

function read(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    throw new Error(`Native iOS graph is incomplete: ${path} is unavailable.`, { cause: error });
  }
}

/** Check the generated target graph that Xcode will actually archive. */
export function verifyIosNativeGraph(
  iosDirectory,
  { watch = false, share = false, widgets = false } = {},
) {
  const ios = resolve(iosDirectory);
  const lock = read(join(ios, 'Podfile.lock'));
  const manifest = read(join(ios, 'Pods', 'Manifest.lock'));
  const project = read(join(ios, 'Pods', 'Pods.xcodeproj', 'project.pbxproj'));
  // The generated project is named after the Expo app name (Amble), so resolve the
  // single aggregate target instead of pinning the historical Amble name.
  const supportRoot = join(ios, 'Pods', 'Target Support Files');
  const aggregates = readdirSync(supportRoot).filter(
    (entry) =>
      entry.startsWith('Pods-') &&
      existsSync(join(supportRoot, entry, `${entry}.release.xcconfig`)),
  );
  if (aggregates.length !== 1) {
    throw new Error(`Native iOS graph is incomplete: expected one Pods-* aggregate target.`);
  }
  const support = join(supportRoot, aggregates[0]);
  const releaseConfig = read(join(support, `${aggregates[0]}.release.xcconfig`));
  const modulesProvider = read(join(support, 'ExpoModulesProvider.swift'));
  for (const moduleName of ['AmbleLiveReplyModule', 'AmbleUsageWidgetModule']) {
    if (!modulesProvider.includes(`${moduleName}.self`)) {
      throw new Error(`Expo's iOS modules provider does not register ${moduleName}.`);
    }
  }
  const linkerFlags = releaseConfig.match(/^OTHER_LDFLAGS\s*=.*$/m)?.[0] ?? '';

  for (const { name, linkerFlag } of requiredPods) {
    const lockedPod = `  - ${name} (`;
    if (!lock.includes(lockedPod) || !manifest.includes(lockedPod)) {
      throw new Error(`Native iOS graph is missing ${name} from the CocoaPods lock or manifest.`);
    }
    if (!project.includes(`/* ${name} */`) || !linkerFlags.includes(linkerFlag)) {
      throw new Error(
        `Native iOS archive target is missing ${name}; regenerate Pods before archiving.`,
      );
    }
  }

  if (watch) {
    // The watch app only reaches the archive when the generated project contains both
    // targets, the phone app's Embed Watch Content phase, and the build edge that
    // makes Xcode build the watch app before that phase copies it.
    const appProjects = readdirSync(ios).filter((entry) => entry.endsWith('.xcodeproj'));
    if (appProjects.length !== 1) {
      throw new Error('Native iOS graph is incomplete: expected one generated app project.');
    }
    const app = read(join(ios, appProjects[0], 'project.pbxproj'));
    for (const name of ['AmbleWatch', 'AmbleWatchWidgets']) {
      if (!app.includes(`name = ${name};`) && !app.includes(`name = "${name}";`)) {
        throw new Error(`Native iOS watch archive target is missing ${name}.`);
      }
    }
    if (!app.includes('in Embed Watch Content')) {
      throw new Error('Native iOS archive target does not embed the watch app.');
    }
    if (!/remoteInfo = "?AmbleWatch"?;/.test(app)) {
      throw new Error(
        'Native iOS archive target does not depend on AmbleWatch; the archive would copy a missing AmbleWatch.app.',
      );
    }
  }

  if (share) {
    // The iOS share extension is a second embedded target. It reaches the share sheet
    // only when the target exists, the phone app embeds its .appex, and both sides
    // carry the same App Group container.
    const appProjects = readdirSync(ios).filter((entry) => entry.endsWith('.xcodeproj'));
    if (appProjects.length !== 1) {
      throw new Error('Native iOS graph is incomplete: expected one generated app project.');
    }
    const app = read(join(ios, appProjects[0], 'project.pbxproj'));
    if (!/name = "?ShareExtension"?;/.test(app) || !app.includes('.appex')) {
      throw new Error(
        'Native iOS share extension target is missing; rerun prebuild with AMBLE_SHARE_IN=1.',
      );
    }
    if (!/productType = "com\.apple\.product-type\.app-extension";/.test(app)) {
      throw new Error('Native iOS share extension target has the wrong product type.');
    }
    if (!/dstSubfolderSpec = 13;/.test(app)) {
      throw new Error('Native iOS archive does not embed the share extension .appex.');
    }
    const group = (read(join(ios, 'ShareExtension', 'ShareExtension.entitlements')).match(
      /<string>(group\.[^<]+)<\/string>/,
    ) ?? [])[1];
    if (group !== 'group.net.lyrestudio.lyre') {
      throw new Error('Native iOS share extension is missing App Group group.net.lyrestudio.lyre.');
    }
    const appEntitlements = readdirSync(
      join(ios, appProjects[0].replace(/\.xcodeproj$/, '')),
    ).filter((entry) => entry.endsWith('.entitlements'));
    const appGroups = appEntitlements
      .map((entry) => read(join(ios, appProjects[0].replace(/\.xcodeproj$/, ''), entry)))
      .join('\n');
    if (!appGroups.includes(`<string>${group}</string>`)) {
      throw new Error(
        `Native iOS app target does not carry the share extension App Group ${group}.`,
      );
    }
  }

  if (widgets) {
    // The widgets extension reads the Plan limits snapshot from the App Group, so the
    // target, its embedded .appex and both entitlement files must be present.
    const appProjects = readdirSync(ios).filter((entry) => entry.endsWith('.xcodeproj'));
    if (appProjects.length !== 1) {
      throw new Error('Native iOS graph is incomplete: expected one generated app project.');
    }
    const app = read(join(ios, appProjects[0], 'project.pbxproj'));
    if (!/name = "?AmbleWidgets"?;/.test(app) || !app.includes('.appex')) {
      throw new Error('Native iOS widgets target is missing; rerun prebuild with AMBLE_WIDGETS=1.');
    }
    if (!/productType = "com\.apple\.product-type\.app-extension";/.test(app)) {
      throw new Error('Native iOS widgets target has the wrong product type.');
    }
    if (!/dstSubfolderSpec = 13;/.test(app)) {
      throw new Error('Native iOS archive does not embed the widgets extension .appex.');
    }
    const group = (read(join(ios, 'AmbleWidgets', 'AmbleWidgets.entitlements')).match(
      /<string>(group\.[^<]+)<\/string>/,
    ) ?? [])[1];
    if (group !== 'group.net.lyrestudio.lyre') {
      throw new Error('Native iOS widgets extension is missing App Group group.net.lyrestudio.lyre.');
    }
    const appEntitlements = readdirSync(
      join(ios, appProjects[0].replace(/\.xcodeproj$/, '')),
    ).filter((entry) => entry.endsWith('.entitlements'));
    const appGroups = appEntitlements
      .map((entry) => read(join(ios, appProjects[0].replace(/\.xcodeproj$/, ''), entry)))
      .join('\n');
    if (!appGroups.includes(`<string>${group}</string>`)) {
      throw new Error(
        `Native iOS app target does not carry the widgets extension App Group ${group}.`,
      );
    }
  }

  return {
    ios,
    requiredPods: requiredPods.map(({ name }) => name),
    ...(watch ? { watchTargets: ['AmbleWatch', 'AmbleWatchWidgets'] } : {}),
    ...(share ? { shareExtensionTarget: 'ShareExtension' } : {}),
    ...(widgets ? { widgetsExtensionTarget: 'AmbleWidgets' } : {}),
    verified: true,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const iosDirectory = process.argv[2];
  if (!iosDirectory) {
    console.error('Usage: node scripts/verify-foundation-ios-native-graph.mjs <ios-directory>');
    process.exitCode = 2;
  } else {
    try {
      // The Apple archive recipe sets this switch when it generates the watch target;
      // an enabled lane must archive the watch app, not just build the phone app.
      console.log(
        JSON.stringify(
          verifyIosNativeGraph(iosDirectory, {
            watch: process.env.AMBLE_WATCH_COMPANION === '1',
            share: process.env.AMBLE_SHARE_IN === '1',
            widgets: process.env.AMBLE_WIDGETS === '1',
          }),
        ),
      );
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
