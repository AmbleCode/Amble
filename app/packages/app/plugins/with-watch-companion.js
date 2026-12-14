const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { withXcodeProject } = require("expo/config-plugins");

const TARGET = "AmbleWatch";
const sources = [
  "AmbleWatchApp.swift",
  "WatchAppDelegate.swift",
  "WatchClient.swift",
  "WatchModels.swift",
  "WatchGlance.swift",
  "WatchTheme.swift",
  "WatchIntents.swift",
  "WatchOpenIntent.swift",
  "WatchVoiceRecorder.swift",
  "WatchSpeaker.swift",
  "WatchAudioSession.swift",
  "WatchProblemLog.swift",
  "BotsView.swift",
  "BotView.swift",
  "RequestsView.swift",
  "RequestDetailView.swift",
  "BotPictures.swift",
  "QuickAsksView.swift",
  "RoutineView.swift",
  "CallView.swift",
];
// The bundled Bot characters, by the id a Bot saves, to their picture in assets/dots.
const characters = require("./watch-characters.json");
/** A watch row is small, so the pictures are shipped at this size. */
const CHARACTER_PIXELS = 120;

function copyCharacter(from, to) {
  fs.copyFileSync(from, to);
  // sips ships with macOS, the only place the watch app is built.
  if (process.platform === "darwin")
    execFileSync("sips", ["-Z", String(CHARACTER_PIXELS), to], { stdio: "ignore" });
}

function writeCharacters(catalog, appRoot) {
  for (const [id, file] of Object.entries(characters)) {
    const imageset = path.join(catalog, `face-${id}.imageset`);
    fs.mkdirSync(imageset, { recursive: true });
    copyCharacter(
      path.join(appRoot, "assets", "dots", `${file}.png`),
      path.join(imageset, "face.png"),
    );
    fs.writeFileSync(
      path.join(imageset, "Contents.json"),
      JSON.stringify(
        {
          images: [{ filename: "face.png", idiom: "universal" }],
          info: { author: "xcode", version: 1 },
        },
        null,
        2,
      ),
    );
  }
}
const WIDGETS = "AmbleWatchWidgets";
// The intent and the shared counts are compiled into both; the Siri shortcuts provider stays
// in the app only.
const widgetSources = [
  { from: "widgets/AmbleWatchWidgets.swift", name: "AmbleWatchWidgets.swift" },
  { from: "WatchOpenIntent.swift", name: "WatchOpenIntent.swift" },
  { from: "WatchGlance.swift", name: "WatchGlance.swift" },
];
const PRIVACY = "PrivacyInfo.xcprivacy";
// The shared container the watch app writes counts into and the widget reads them from. It
// needs an App Group on both watch App IDs and profiles made after that. The entitlements files
// are always written; a target uses them when LYRE_WATCH_APP_GROUP=1 at prebuild (simulator
// and device testing), and config/apple/configure-ios.rb decides again from the release
// profiles before an archive.
const appGroupFor = (bundleIdentifier) => `group.${bundleIdentifier}.watchkitapp`;
const entitlementsFile = (target) => `${target}.entitlements`;
const unquote = (value) => String(value ?? "").replace(/^"|"$/g, "");

// xcode's addTargetDependency writes into PBXTargetDependency and
// PBXContainerItemProxy, and silently does nothing when either section is absent.
// The Expo template omits both, so the watch app and widget were embedded without
// a build dependency: the archive never built them and the copy phase failed on
// AmbleWatch.app. Create the sections first, and never add a duplicate edge.
function ensureDependencySections(project) {
  const objects = project.hash.project.objects;
  objects.PBXTargetDependency ??= {};
  objects.PBXContainerItemProxy ??= {};
}

function ensureTargetDependency(project, targetId, dependencyId) {
  ensureDependencySections(project);
  const dependencies = project.pbxNativeTargetSection()[targetId].dependencies ?? [];
  const present = dependencies.some(({ value }) => {
    const entry = project.hash.project.objects.PBXTargetDependency[value];
    return entry && unquote(entry.target) === dependencyId;
  });
  if (!present) project.addTargetDependency(targetId, [dependencyId]);
}

function applyAppGroup(settings, target, appGroup) {
  if (appGroup) settings.CODE_SIGN_ENTITLEMENTS = `"${target}/${entitlementsFile(target)}"`;
  else delete settings.CODE_SIGN_ENTITLEMENTS;
}

function configureWatchTarget(project, { bundleIdentifier, version, buildNumber, appGroup }) {
  if (!/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(bundleIdentifier ?? ""))
    throw new Error("WATCH_BUILD_CONFIGURATION: A companion iOS bundle identifier is required.");
  const targets = project.pbxNativeTargetSection();
  let target = Object.entries(targets).find(
    ([id, value]) => !id.endsWith("_comment") && unquote(value.name) === TARGET,
  );
  if (target) {
    const list = project.pbxXCConfigurationList()[target[1].buildConfigurationList];
    if (
      !list.buildConfigurations.every(
        ({ value }) =>
          project.pbxXCBuildConfigurationSection()[value].buildSettings
            .LYRE_WATCH_COMPANION_TARGET === "YES",
      )
    )
      throw new Error(
        "WATCH_BUILD_CONFIGURATION: Refusing to replace an unmanaged AmbleWatch target.",
      );
  } else {
    const created = project.addTarget(
      TARGET,
      "application",
      TARGET,
      `${bundleIdentifier}.watchkitapp`,
    );
    target = [created.uuid, created.pbxNativeTarget];
    project.addBuildPhase([], "PBXSourcesBuildPhase", "Sources", created.uuid);
    project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", created.uuid);
    project.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", created.uuid);
    const group = project.addPbxGroup([], TARGET, TARGET);
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);
    for (const source of sources)
      project.addSourceFile(source, { target: created.uuid }, group.uuid);
    for (const resource of ["AmbleWatchAssets.xcassets", "PrivacyInfo.xcprivacy"]) {
      const file = project.addFile(resource, group.uuid, { target: created.uuid });
      file.uuid = project.generateUuid();
      file.target = created.uuid;
      project.addToPbxBuildFileSection(file);
      project.addToPbxResourcesBuildPhase(file);
    }
    // Use the exact product reference, with no second build product or extension.
    const embedded = project.generateUuid();
    project.pbxBuildFileSection()[embedded] = {
      isa: "PBXBuildFile",
      fileRef: created.pbxNativeTarget.productReference,
      fileRef_comment: `${TARGET}.app`,
      settings: { ATTRIBUTES: ["RemoveHeadersOnCopy"] },
    };
    project.pbxBuildFileSection()[`${embedded}_comment`] = `${TARGET}.app in Embed Watch Content`;
    const phase = project.addBuildPhase(
      [],
      "PBXCopyFilesBuildPhase",
      "Embed Watch Content",
      project.getFirstTarget().uuid,
      "watch2_app",
      '"$(CONTENTS_FOLDER_PATH)/Watch"',
    );
    phase.buildPhase.files.push({
      value: embedded,
      comment: `${TARGET}.app in Embed Watch Content`,
    });
  }
  const list = project.pbxXCConfigurationList()[target[1].buildConfigurationList];
  const parentList =
    project.pbxXCConfigurationList()[project.getFirstTarget().firstTarget.buildConfigurationList];
  for (const { value, comment } of list.buildConfigurations) {
    const settings = project.pbxXCBuildConfigurationSection()[value].buildSettings;
    const parentRef =
      parentList.buildConfigurations.find((item) => item.comment === comment) ??
      parentList.buildConfigurations[0];
    const parent = project.pbxXCBuildConfigurationSection()[parentRef.value].buildSettings;
    Object.assign(settings, {
      LYRE_WATCH_COMPANION_TARGET: "YES",
      PRODUCT_BUNDLE_IDENTIFIER: `"${bundleIdentifier}.watchkitapp"`,
      PRODUCT_NAME: `"${TARGET}"`,
      PRODUCT_MODULE_NAME: TARGET,
      SDKROOT: "watchos",
      SUPPORTED_PLATFORMS: '"watchos watchsimulator"',
      WATCHOS_DEPLOYMENT_TARGET: "10.0",
      TARGETED_DEVICE_FAMILY: "4",
      SWIFT_VERSION: "5.0",
      SWIFT_STRICT_CONCURRENCY: "minimal",
      GENERATE_INFOPLIST_FILE: "YES",
      INFOPLIST_KEY_CFBundleDisplayName: '"Amble"',
      INFOPLIST_KEY_WKApplication: "YES",
      INFOPLIST_KEY_NSMicrophoneUsageDescription:
        '"Record a voice note that your iPhone turns into text. Nothing is sent to an agent until you review it."',
      INFOPLIST_KEY_WKCompanionAppBundleIdentifier: `"${bundleIdentifier}"`,
      INFOPLIST_KEY_WKRunsIndependentlyOfCompanionApp: "NO",
      MARKETING_VERSION: `"${version}"`,
      CURRENT_PROJECT_VERSION: `"${buildNumber}"`,
      CODE_SIGN_STYLE: "Automatic",
      SKIP_INSTALL: "YES",
      ASSETCATALOG_COMPILER_APPICON_NAME: "AppIcon",
      LD_RUNPATH_SEARCH_PATHS: '"$(inherited) @executable_path/Frameworks"',
      ...(parent.DEVELOPMENT_TEAM ? { DEVELOPMENT_TEAM: parent.DEVELOPMENT_TEAM } : {}),
    });
    // addTarget's legacy defaults must not leak an iPhone plist or deployment target.
    delete settings.INFOPLIST_FILE;
    delete settings.IPHONEOS_DEPLOYMENT_TARGET;
    applyAppGroup(settings, TARGET, appGroup);
  }
  // The phone target's Embed Watch Content phase copies this target's product, so
  // the watch app must build first. Without the explicit edge the archive copies a
  // missing AmbleWatch.app.
  ensureTargetDependency(project, project.getFirstTarget().uuid, target[0]);
  return target[0];
}

/** A WidgetKit extension (complication + control) embedded in the watch app only. */
function configureWatchWidgets(
  project,
  watchTargetId,
  { bundleIdentifier, version, buildNumber, appGroup },
) {
  const targets = project.pbxNativeTargetSection();
  const configsOf = (value) => {
    const list = project.pbxXCConfigurationList()[value.buildConfigurationList];
    return list.buildConfigurations.map(
      ({ value: id }) => project.pbxXCBuildConfigurationSection()[id].buildSettings,
    );
  };
  let target = Object.entries(targets).find(
    ([id, value]) => !id.endsWith("_comment") && unquote(value.name) === WIDGETS,
  );
  if (target) {
    if (!configsOf(target[1]).every((settings) => settings.LYRE_WATCH_WIDGETS_TARGET === "YES"))
      throw new Error(
        "WATCH_BUILD_CONFIGURATION: Refusing to replace an unmanaged AmbleWatchWidgets target.",
      );
  } else {
    const first = project.getFirstTarget().firstTarget;
    const dependenciesBefore = first.dependencies.length;
    const created = project.addTarget(
      WIDGETS,
      "application",
      WIDGETS,
      `${bundleIdentifier}.watchkitapp.widgets`,
    );
    // addTarget makes the iPhone app depend on every target it creates. Only the watch app embeds this one.
    first.dependencies.splice(dependenciesBefore);
    created.pbxNativeTarget.productType = '"com.apple.product-type.app-extension"';
    const reference = project.pbxFileReferenceSection()[created.pbxNativeTarget.productReference];
    reference.explicitFileType = '"wrapper.app-extension"';
    reference.path = `"${WIDGETS}.appex"`;
    reference.name = `"${WIDGETS}.appex"`;
    target = [created.uuid, created.pbxNativeTarget];
    project.addBuildPhase([], "PBXSourcesBuildPhase", "Sources", created.uuid);
    project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", created.uuid);
    project.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", created.uuid);
    const group = project.addPbxGroup([], WIDGETS, WIDGETS);
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);
    for (const source of widgetSources)
      project.addSourceFile(source.name, { target: created.uuid }, group.uuid);
    // addSourceFile resolves a basename the watch app already added to that existing reference and
    // makes no build file, so a shared source never reached this target. Add it explicitly.
    const sourcesPhase = project.pbxSourcesBuildPhaseObj(created.uuid);
    for (const source of widgetSources) {
      const fileRef = Object.entries(project.pbxFileReferenceSection()).find(
        ([id, value]) =>
          !id.endsWith("_comment") && unquote(value.path ?? "").endsWith(source.name),
      );
      if (!fileRef)
        throw new Error(`WATCH_BUILD_CONFIGURATION: Missing reference for ${source.name}.`);
      const buildFiles = project.pbxBuildFileSection();
      const present = sourcesPhase.files.some(
        ({ value }) => buildFiles[value] && buildFiles[value].fileRef === fileRef[0],
      );
      if (present) continue;
      const buildId = project.generateUuid();
      buildFiles[buildId] = {
        isa: "PBXBuildFile",
        fileRef: fileRef[0],
        fileRef_comment: source.name,
      };
      buildFiles[`${buildId}_comment`] = `${source.name} in Sources`;
      sourcesPhase.files.push({ value: buildId, comment: `${source.name} in Sources` });
    }
    project.addFile("Info.plist", group.uuid);
    // The watch app already references a file with this name, and addFile refuses a second one,
    // so the widget's privacy manifest gets its own reference and resource entry.
    const privacyRef = project.generateUuid();
    project.pbxFileReferenceSection()[privacyRef] = {
      isa: "PBXFileReference",
      lastKnownFileType: "text.xml",
      path: PRIVACY,
      sourceTree: '"<group>"',
    };
    project.pbxFileReferenceSection()[`${privacyRef}_comment`] = PRIVACY;
    group.pbxGroup.children.push({ value: privacyRef, comment: PRIVACY });
    const privacyBuild = project.generateUuid();
    project.pbxBuildFileSection()[privacyBuild] = {
      isa: "PBXBuildFile",
      fileRef: privacyRef,
      fileRef_comment: PRIVACY,
    };
    project.pbxBuildFileSection()[`${privacyBuild}_comment`] = `${PRIVACY} in Resources`;
    project
      .pbxResourcesBuildPhaseObj(created.uuid)
      .files.push({ value: privacyBuild, comment: `${PRIVACY} in Resources` });
    const embedded = project.generateUuid();
    project.pbxBuildFileSection()[embedded] = {
      isa: "PBXBuildFile",
      fileRef: created.pbxNativeTarget.productReference,
      fileRef_comment: `${WIDGETS}.appex`,
      settings: { ATTRIBUTES: ["RemoveHeadersOnCopy"] },
    };
    project.pbxBuildFileSection()[`${embedded}_comment`] =
      `${WIDGETS}.appex in Embed Foundation Extensions`;
    const phase = project.addBuildPhase(
      [],
      "PBXCopyFilesBuildPhase",
      "Embed Foundation Extensions",
      watchTargetId,
      "app_extension",
      '""',
    );
    phase.buildPhase.files.push({
      value: embedded,
      comment: `${WIDGETS}.appex in Embed Foundation Extensions`,
    });
    ensureTargetDependency(project, watchTargetId, created.uuid);
  }
  ensureTargetDependency(project, watchTargetId, target[0]);
  const watchSettings = configsOf(targets[watchTargetId]);
  configsOf(target[1]).forEach((settings, index) => {
    Object.assign(settings, {
      LYRE_WATCH_WIDGETS_TARGET: "YES",
      PRODUCT_BUNDLE_IDENTIFIER: `"${bundleIdentifier}.watchkitapp.widgets"`,
      PRODUCT_NAME: `"${WIDGETS}"`,
      PRODUCT_MODULE_NAME: WIDGETS,
      SDKROOT: "watchos",
      SUPPORTED_PLATFORMS: '"watchos watchsimulator"',
      WATCHOS_DEPLOYMENT_TARGET: "10.0",
      TARGETED_DEVICE_FAMILY: "4",
      SWIFT_VERSION: "5.0",
      SWIFT_STRICT_CONCURRENCY: "minimal",
      GENERATE_INFOPLIST_FILE: "YES",
      INFOPLIST_FILE: `"${WIDGETS}/Info.plist"`,
      INFOPLIST_KEY_CFBundleDisplayName: '"Amble"',
      MARKETING_VERSION: `"${version}"`,
      CURRENT_PROJECT_VERSION: `"${buildNumber}"`,
      CODE_SIGN_STYLE: "Automatic",
      SKIP_INSTALL: "YES",
      LD_RUNPATH_SEARCH_PATHS:
        '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"',
      ...((watchSettings[index] ?? watchSettings[0]).DEVELOPMENT_TEAM
        ? { DEVELOPMENT_TEAM: (watchSettings[index] ?? watchSettings[0]).DEVELOPMENT_TEAM }
        : {}),
    });
    delete settings.IPHONEOS_DEPLOYMENT_TARGET;
    applyAppGroup(settings, WIDGETS, appGroup);
  });
  return target[0];
}

function writeAppGroupEntitlements(directory, target, appGroup) {
  const file = path.join(directory, entitlementsFile(target));
  if (!appGroup) {
    fs.rmSync(file, { force: true });
    return;
  }
  if (!/^group\.[A-Za-z0-9.-]+$/.test(appGroup))
    throw new Error("WATCH_BUILD_CONFIGURATION: The watch app group identifier is invalid.");
  fs.writeFileSync(
    file,
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>com.apple.security.application-groups</key>
\t<array>
\t\t<string>${appGroup}</string>
\t</array>
</dict>
</plist>
`,
  );
}

function writeWatchSources(iosRoot, appRoot, { appGroup } = {}) {
  const destination = path.join(iosRoot, TARGET);
  fs.mkdirSync(destination, { recursive: true });
  for (const source of sources)
    fs.copyFileSync(path.join(appRoot, "watchos", source), path.join(destination, source));
  fs.copyFileSync(
    path.join(appRoot, "watchos", "PrivacyInfo.xcprivacy"),
    path.join(destination, "PrivacyInfo.xcprivacy"),
  );
  const widgets = path.join(iosRoot, WIDGETS);
  fs.mkdirSync(widgets, { recursive: true });
  for (const source of widgetSources)
    fs.copyFileSync(path.join(appRoot, "watchos", source.from), path.join(widgets, source.name));
  for (const file of ["Info.plist", PRIVACY])
    fs.copyFileSync(path.join(appRoot, "watchos", "widgets", file), path.join(widgets, file));
  writeAppGroupEntitlements(destination, TARGET, appGroup);
  writeAppGroupEntitlements(widgets, WIDGETS, appGroup);
  const catalog = path.join(destination, "AmbleWatchAssets.xcassets");
  writeCharacters(catalog, appRoot);
  const icons = path.join(catalog, "AppIcon.appiconset");
  fs.mkdirSync(icons, { recursive: true });
  fs.copyFileSync(path.join(appRoot, "assets", "images", "icon.png"), path.join(icons, "icon.png"));
  fs.writeFileSync(
    path.join(icons, "Contents.json"),
    JSON.stringify(
      {
        images: [
          { filename: "icon.png", idiom: "universal", platform: "watchos", size: "1024x1024" },
        ],
        info: { author: "xcode", version: 1 },
      },
      null,
      2,
    ),
  );
}

function writeWatchScheme(projectFile, targetId) {
  const container = path.dirname(projectFile);
  if (!container.endsWith(".xcodeproj") || !/^[A-Fa-f0-9]{24}$/.test(targetId))
    throw new Error("WATCH_BUILD_CONFIGURATION: A generated Xcode watch target is required.");
  const directory = path.join(container, "xcshareddata", "xcschemes");
  const file = path.join(directory, `${TARGET}.xcscheme`);
  const marker = "<!-- Generated by Amble watch companion -->";
  if (fs.existsSync(file) && !fs.readFileSync(file, "utf8").includes(marker)) return;
  const escapedContainer = path
    .basename(container)
    .replace(
      /[&<>"']/g,
      (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char],
    );
  const reference = `<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="${targetId}" BuildableName="${TARGET}.app" BlueprintName="${TARGET}" ReferencedContainer="container:${escapedContainer}"/>`;
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(
    file,
    `<?xml version="1.0" encoding="UTF-8"?>
${marker}
<Scheme LastUpgradeVersion="1600" version="1.3">
  <BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES">
    <BuildActionEntries><BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES">${reference}</BuildActionEntry></BuildActionEntries>
  </BuildAction>
  <LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB" launchStyle="0" useCustomWorkingDirectory="NO" ignoresPersistentStateOnLaunch="NO" debugDocumentVersioning="YES" debugServiceExtension="internal" allowLocationSimulation="YES">
    <BuildableProductRunnable runnableDebuggingMode="0">${reference}</BuildableProductRunnable>
  </LaunchAction>
  <ProfileAction buildConfiguration="Release" shouldUseLaunchSchemeArgsEnv="YES" savedToolIdentifier="" useCustomWorkingDirectory="NO" debugDocumentVersioning="YES"><BuildableProductRunnable runnableDebuggingMode="0">${reference}</BuildableProductRunnable></ProfileAction>
  <AnalyzeAction buildConfiguration="Debug"/>
  <ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"/>
</Scheme>
`,
  );
}

module.exports = function withWatchCompanion(config) {
  return withXcodeProject(config, (mod) => {
    const options = {
      bundleIdentifier: config.ios?.bundleIdentifier,
      version: config.version ?? "1.0.0",
      buildNumber: config.ios?.buildNumber ?? "1",
      appGroup: process.env.LYRE_WATCH_APP_GROUP === "1",
    };
    writeWatchSources(mod.modRequest.platformProjectRoot, mod.modRequest.projectRoot, {
      appGroup: appGroupFor(options.bundleIdentifier),
    });
    const targetId = configureWatchTarget(mod.modResults, options);
    configureWatchWidgets(mod.modResults, targetId, options);
    writeWatchScheme(mod.modResults.filepath, targetId);
    return mod;
  });
};
module.exports.configureWatchTarget = configureWatchTarget;
module.exports.configureWatchWidgets = configureWatchWidgets;
module.exports.writeWatchSources = writeWatchSources;
module.exports.writeWatchScheme = writeWatchScheme;
module.exports.appGroupFor = appGroupFor;
