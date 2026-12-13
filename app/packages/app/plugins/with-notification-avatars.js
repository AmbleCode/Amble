const fs = require("node:fs");
const path = require("node:path");
const {
  withAndroidManifest,
  withDangerousMod,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject,
} = require("expo/config-plugins");

// Bot pictures on notifications, following Hermes Conduit (MIT, kaishi00/hermes-conduit,
// e435d2d654b0d33a74fe8634b279ed433b536162): the app keeps a still copy of each Bot's picture in a
// folder its notification code can read, and a push that names a Bot becomes a message from it.
//
// iOS: a Notification Service Extension (Conduit's ConduitNotificationService) with the
// Communication Notifications capability and an App Group shared with the app.
// Android: a NotificationsService subclass that draws the Bot as the MessagingStyle sender.
//
// The same extension and receiver open sealed pushes (src/features/navigation/push-encryption).
//
// Added only when LYRE_NOTIFICATION_AVATARS=1 or LYRE_PUSH_ENCRYPTION=1 at prebuild, until a device
// build has been checked. See docs/implementation/bot-notification-avatars.md.

const TARGET = "AmbleNotificationService";
const SWIFT_SOURCES = [
  "NotificationService.swift",
  "NotificationSenderPicture.swift",
  "NotificationAvatars.swift",
  "NotificationSealedPush.swift",
];
const PRIVACY = "PrivacyInfo.xcprivacy";
const COMMUNICATION = "com.apple.developer.usernotifications.communication";
const APP_GROUPS = "com.apple.security.application-groups";
const MESSAGE_INTENT = "INSendMessageIntent";
const ANDROID_PACKAGE = "net.lyrestudio.amble.notificationavatars";
const ANDROID_RECEIVER = `${ANDROID_PACKAGE}.AmbleNotificationsService`;
const ANDROID_SOURCES = [
  "AmbleNotificationsService.kt",
  "NotificationAvatars.kt",
  "NotificationSenderPicture.kt",
  "NotificationSealedPush.kt",
  "NotificationPushKeys.kt",
];
const NOTIFICATION_EVENT = "expo.modules.notifications.NOTIFICATION_EVENT";
const IOS_DEPLOYMENT_TARGET = "15.1";

const unquote = (value) => String(value ?? "").replace(/^"|"$/g, "");
// The App Group already registered for the share extension and Watch (Apple Developer, 2026-12-03).
const appGroupFor = (bundleIdentifier) => `group.${bundleIdentifier}`;
const extensionBundleFor = (bundleIdentifier) => `${bundleIdentifier}.NotificationService`;

function requireBundleIdentifier(bundleIdentifier) {
  if (!/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(bundleIdentifier ?? ""))
    throw new Error("NOTIFICATION_AVATARS_CONFIGURATION: An iOS bundle identifier is required.");
  return bundleIdentifier;
}

/** The app's entitlements: Communication Notifications and the shared App Group, kept unique. */
function applyAppEntitlements(entitlements, bundleIdentifier) {
  const group = appGroupFor(requireBundleIdentifier(bundleIdentifier));
  const groups = Array.isArray(entitlements[APP_GROUPS]) ? entitlements[APP_GROUPS] : [];
  return {
    ...entitlements,
    [COMMUNICATION]: true,
    [APP_GROUPS]: [...new Set([...groups, group])],
  };
}

/** Conduit's Info.plist declares INSendMessageIntent so iOS accepts the donated interaction. */
function applyAppInfo(plist) {
  const types = Array.isArray(plist.NSUserActivityTypes) ? plist.NSUserActivityTypes : [];
  return { ...plist, NSUserActivityTypes: [...new Set([...types, MESSAGE_INTENT])] };
}

function extensionEntitlements(bundleIdentifier) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>${COMMUNICATION}</key>
\t<true/>
\t<key>${APP_GROUPS}</key>
\t<array>
\t\t<string>${appGroupFor(bundleIdentifier)}</string>
\t</array>
</dict>
</plist>
`;
}

function writeExtensionSources(iosRoot, appRoot, bundleIdentifier) {
  const destination = path.join(iosRoot, TARGET);
  fs.mkdirSync(destination, { recursive: true });
  for (const file of [...SWIFT_SOURCES, "Info.plist", PRIVACY])
    fs.copyFileSync(
      path.join(appRoot, "ios-notification-service", file),
      path.join(destination, file),
    );
  fs.writeFileSync(
    path.join(destination, `${TARGET}.entitlements`),
    extensionEntitlements(requireBundleIdentifier(bundleIdentifier)),
  );
}

function configsOf(project, nativeTarget) {
  const list = project.pbxXCConfigurationList()[nativeTarget.buildConfigurationList];
  return list.buildConfigurations.map(({ value, comment }) => ({
    comment,
    settings: project.pbxXCBuildConfigurationSection()[value].buildSettings,
  }));
}

/** Adds (or updates) the extension target, embedded in the app and built before it. */
function configureExtensionTarget(project, { bundleIdentifier, version, buildNumber }) {
  requireBundleIdentifier(bundleIdentifier);
  const objects = project.hash.project.objects;
  // xcode's addTargetDependency silently does nothing without these sections (see the watch plugin).
  objects.PBXTargetDependency ??= {};
  objects.PBXContainerItemProxy ??= {};
  const targets = project.pbxNativeTargetSection();
  let target = Object.entries(targets).find(
    ([id, value]) => !id.endsWith("_comment") && unquote(value.name) === TARGET,
  );
  if (target) {
    if (
      !configsOf(project, target[1]).every(
        ({ settings }) => settings.AMBLE_NOTIFICATION_SERVICE_TARGET === "YES",
      )
    )
      throw new Error(
        "NOTIFICATION_AVATARS_CONFIGURATION: Refusing to replace an unmanaged AmbleNotificationService target.",
      );
  } else {
    const created = project.addTarget(
      TARGET,
      "app_extension",
      TARGET,
      extensionBundleFor(bundleIdentifier),
    );
    target = [created.uuid, created.pbxNativeTarget];
    project.addBuildPhase([], "PBXSourcesBuildPhase", "Sources", created.uuid);
    project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", created.uuid);
    project.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", created.uuid);
    const group = project.addPbxGroup([], TARGET, TARGET);
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);
    for (const source of SWIFT_SOURCES)
      project.addSourceFile(source, { target: created.uuid }, group.uuid);
    project.addFile("Info.plist", group.uuid);
    project.addFile(`${TARGET}.entitlements`, group.uuid);
    const privacy = project.addFile(PRIVACY, group.uuid, { target: created.uuid });
    if (privacy) {
      privacy.uuid = project.generateUuid();
      privacy.target = created.uuid;
      project.addToPbxBuildFileSection(privacy);
      project.addToPbxResourcesBuildPhase(privacy);
    }
  }
  const parent = configsOf(project, project.getFirstTarget().firstTarget);
  for (const { comment, settings } of configsOf(project, target[1])) {
    const parentSettings = (parent.find((entry) => entry.comment === comment) ?? parent[0])
      .settings;
    Object.assign(settings, {
      AMBLE_NOTIFICATION_SERVICE_TARGET: "YES",
      AMBLE_NOTIFICATION_APP_GROUP: `"${appGroupFor(bundleIdentifier)}"`,
      PRODUCT_BUNDLE_IDENTIFIER: `"${extensionBundleFor(bundleIdentifier)}"`,
      PRODUCT_NAME: `"${TARGET}"`,
      PRODUCT_MODULE_NAME: TARGET,
      INFOPLIST_FILE: `"${TARGET}/Info.plist"`,
      CODE_SIGN_ENTITLEMENTS: `"${TARGET}/${TARGET}.entitlements"`,
      CODE_SIGN_STYLE: "Automatic",
      IPHONEOS_DEPLOYMENT_TARGET: IOS_DEPLOYMENT_TARGET,
      TARGETED_DEVICE_FAMILY: '"1,2"',
      SDKROOT: "iphoneos",
      SWIFT_VERSION: "5.0",
      MARKETING_VERSION: `"${version}"`,
      CURRENT_PROJECT_VERSION: `"${buildNumber}"`,
      SKIP_INSTALL: "YES",
      APPLICATION_EXTENSION_API_ONLY: "YES",
      LD_RUNPATH_SEARCH_PATHS:
        '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"',
      ...(parentSettings.DEVELOPMENT_TEAM
        ? { DEVELOPMENT_TEAM: parentSettings.DEVELOPMENT_TEAM }
        : {}),
    });
  }
  return target[0];
}

/** EAS signs the extension with its own profile when it is listed here. */
function withEasAppExtension(config) {
  const bundleIdentifier = requireBundleIdentifier(config.ios?.bundleIdentifier);
  const extra = config.extra ?? {};
  const eas = extra.eas ?? {};
  const build = eas.build ?? {};
  const experimental = build.experimental ?? {};
  const ios = experimental.ios ?? {};
  const appExtensions = (ios.appExtensions ?? []).filter((entry) => entry.targetName !== TARGET);
  appExtensions.push({
    targetName: TARGET,
    bundleIdentifier: extensionBundleFor(bundleIdentifier),
    entitlements: {
      [COMMUNICATION]: true,
      [APP_GROUPS]: [appGroupFor(bundleIdentifier)],
    },
  });
  return {
    ...config,
    extra: {
      ...extra,
      eas: {
        ...eas,
        build: { ...build, experimental: { ...experimental, ios: { ...ios, appExtensions } } },
      },
    },
  };
}

/** The receiver that draws a Bot's notification, ahead of Expo's (priority -1). */
function applyAndroidReceiver(manifest) {
  const application = manifest.manifest.application?.[0];
  if (!application)
    throw new Error("NOTIFICATION_AVATARS_CONFIGURATION: The Android manifest has no application.");
  const receivers = (application.receiver ?? []).filter(
    (receiver) => receiver.$?.["android:name"] !== ANDROID_RECEIVER,
  );
  receivers.push({
    $: { "android:name": ANDROID_RECEIVER, "android:enabled": "true", "android:exported": "false" },
    "intent-filter": [
      { $: { "android:priority": "0" }, action: [{ $: { "android:name": NOTIFICATION_EVENT } }] },
    ],
  });
  application.receiver = receivers;
  return manifest;
}

function writeAndroidSources(androidRoot, appRoot) {
  const destination = path.join(
    androidRoot,
    "app",
    "src",
    "main",
    "java",
    ...ANDROID_PACKAGE.split("."),
  );
  fs.mkdirSync(destination, { recursive: true });
  for (const file of ANDROID_SOURCES)
    fs.copyFileSync(
      path.join(appRoot, "android-notification-avatars", file),
      path.join(destination, file),
    );
}

module.exports = function withNotificationAvatars(config) {
  let next = withEasAppExtension(config);
  next = withEntitlementsPlist(next, (mod) => {
    mod.modResults = applyAppEntitlements(mod.modResults, mod.ios?.bundleIdentifier);
    return mod;
  });
  next = withInfoPlist(next, (mod) => {
    mod.modResults = applyAppInfo(mod.modResults);
    return mod;
  });
  next = withXcodeProject(next, (mod) => {
    const options = {
      bundleIdentifier: mod.ios?.bundleIdentifier,
      version: mod.version ?? "1.0.0",
      buildNumber: mod.ios?.buildNumber ?? "1",
    };
    writeExtensionSources(
      mod.modRequest.platformProjectRoot,
      mod.modRequest.projectRoot,
      options.bundleIdentifier,
    );
    configureExtensionTarget(mod.modResults, options);
    return mod;
  });
  next = withAndroidManifest(next, (mod) => {
    mod.modResults = applyAndroidReceiver(mod.modResults);
    return mod;
  });
  next = withDangerousMod(next, [
    "android",
    (mod) => {
      writeAndroidSources(mod.modRequest.platformProjectRoot, mod.modRequest.projectRoot);
      return mod;
    },
  ]);
  return next;
};
module.exports.TARGET = TARGET;
module.exports.ANDROID_RECEIVER = ANDROID_RECEIVER;
module.exports.appGroupFor = appGroupFor;
module.exports.applyAppEntitlements = applyAppEntitlements;
module.exports.applyAppInfo = applyAppInfo;
module.exports.applyAndroidReceiver = applyAndroidReceiver;
module.exports.configureExtensionTarget = configureExtensionTarget;
module.exports.extensionEntitlements = extensionEntitlements;
module.exports.withEasAppExtension = withEasAppExtension;
module.exports.writeAndroidSources = writeAndroidSources;
module.exports.writeExtensionSources = writeExtensionSources;
