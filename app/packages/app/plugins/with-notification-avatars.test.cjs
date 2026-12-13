const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const xcode = require("xcode");
const {
  TARGET,
  ANDROID_RECEIVER,
  appGroupFor,
  applyAppEntitlements,
  applyAppInfo,
  applyAndroidReceiver,
  configureExtensionTarget,
  extensionEntitlements,
  withEasAppExtension,
  writeAndroidSources,
  writeExtensionSources,
} = require("./with-notification-avatars");

const appRoot = path.join(__dirname, "..");
const options = {
  bundleIdentifier: "net.lyrestudio.lyre.debug",
  version: "0.2.4",
  buildNumber: "9",
};

function projectFixture() {
  const project = xcode.project("fixture.pbxproj");
  project.hash = {
    project: {
      archiveVersion: 1,
      classes: {},
      objectVersion: 54,
      objects: {
        PBXBuildFile: {},
        PBXFileReference: {},
        PBXNativeTarget: {},
        PBXGroup: {
          A00000000000000000000001: { isa: "PBXGroup", children: [], sourceTree: '"<group>"' },
        },
        PBXProject: {
          A00000000000000000000002: {
            isa: "PBXProject",
            mainGroup: "A00000000000000000000001",
            targets: [],
            attributes: {},
          },
        },
        XCConfigurationList: {},
        XCBuildConfiguration: {},
      },
      rootObject: "A00000000000000000000002",
    },
  };
  project.addTarget("Amble", "application", "Amble", options.bundleIdentifier);
  return project;
}

const configs = (project, target) => {
  const list =
    project.pbxXCConfigurationList()[
      project.pbxNativeTargetSection()[target].buildConfigurationList
    ];
  return list.buildConfigurations.map(
    ({ value }) => project.pbxXCBuildConfigurationSection()[value].buildSettings,
  );
};

test("the app gains Communication Notifications and the shared App Group, keeping its own", () => {
  const entitlements = applyAppEntitlements(
    {
      "com.apple.developer.networking.multicast": true,
      "com.apple.security.application-groups": ["group.net.lyrestudio.lyre.debug.watchkitapp"],
    },
    options.bundleIdentifier,
  );
  assert.deepEqual(entitlements, {
    "com.apple.developer.networking.multicast": true,
    "com.apple.developer.usernotifications.communication": true,
    "com.apple.security.application-groups": [
      "group.net.lyrestudio.lyre.debug.watchkitapp",
      "group.net.lyrestudio.lyre.debug",
    ],
  });
  // Applying twice adds nothing.
  assert.deepEqual(applyAppEntitlements(entitlements, options.bundleIdentifier), entitlements);
  assert.throws(() => applyAppEntitlements({}, undefined), /NOTIFICATION_AVATARS_CONFIGURATION/);
});

test("the app declares INSendMessageIntent once, beside its other activity types", () => {
  const plist = applyAppInfo({ NSUserActivityTypes: ["INStartCallIntent"] });
  assert.deepEqual(plist.NSUserActivityTypes, ["INStartCallIntent", "INSendMessageIntent"]);
  assert.deepEqual(applyAppInfo(plist).NSUserActivityTypes, plist.NSUserActivityTypes);
});

test("adds one managed extension target, embedded in and built before the app", () => {
  const project = projectFixture();
  const target = configureExtensionTarget(project, options);
  assert.equal(configureExtensionTarget(project, options), target);
  const native = project.pbxNativeTargetSection();
  assert.equal(Object.keys(native).filter((id) => !id.endsWith("_comment")).length, 2);
  assert.equal(native[target].productType, '"com.apple.product-type.app-extension"');
  const embed = Object.values(project.hash.project.objects.PBXCopyFilesBuildPhase).filter(
    (value) => typeof value === "object",
  );
  assert.equal(embed.length, 1);
  assert.equal(embed[0].dstSubfolderSpec, 13);
  assert.equal(embed[0].files.length, 1);
  const app = project.getFirstTarget().firstTarget;
  assert.equal(app.dependencies.length, 1);
  for (const settings of configs(project, target)) {
    assert.equal(
      settings.PRODUCT_BUNDLE_IDENTIFIER,
      '"net.lyrestudio.lyre.debug.NotificationService"',
    );
    assert.equal(settings.AMBLE_NOTIFICATION_APP_GROUP, '"group.net.lyrestudio.lyre.debug"');
    assert.equal(settings.CODE_SIGN_ENTITLEMENTS, `"${TARGET}/${TARGET}.entitlements"`);
    assert.equal(settings.INFOPLIST_FILE, `"${TARGET}/Info.plist"`);
    assert.equal(settings.IPHONEOS_DEPLOYMENT_TARGET, "15.1");
    assert.equal(settings.MARKETING_VERSION, '"0.2.4"');
  }
  const sources = native[target].buildPhases
    .map(({ value }) => project.hash.project.objects.PBXSourcesBuildPhase[value])
    .find(Boolean);
  assert.equal(sources.files.length, 4);
  // A notification extension needs no background mode, VoIP or push-type change.
  assert.doesNotMatch(project.writeSync(), /UIBackgroundModes|voip/i);
});

test("a production identity updates the same target and a foreign target is refused", () => {
  const project = projectFixture();
  const target = configureExtensionTarget(project, options);
  configureExtensionTarget(project, { ...options, bundleIdentifier: "net.lyrestudio.lyre" });
  for (const settings of configs(project, target))
    assert.equal(settings.PRODUCT_BUNDLE_IDENTIFIER, '"net.lyrestudio.lyre.NotificationService"');
  const foreign = projectFixture();
  foreign.addTarget(TARGET, "app_extension", TARGET, "other.identifier");
  assert.throws(
    () => configureExtensionTarget(foreign, options),
    /unmanaged AmbleNotificationService/,
  );
});

test("EAS signs the extension with the same capabilities, listed once", () => {
  const config = withEasAppExtension(
    withEasAppExtension({
      ios: { bundleIdentifier: "net.lyrestudio.lyre" },
      extra: { eas: { projectId: "project" } },
    }),
  );
  assert.equal(config.extra.eas.projectId, "project");
  assert.deepEqual(config.extra.eas.build.experimental.ios.appExtensions, [
    {
      targetName: TARGET,
      bundleIdentifier: "net.lyrestudio.lyre.NotificationService",
      entitlements: {
        "com.apple.developer.usernotifications.communication": true,
        "com.apple.security.application-groups": ["group.net.lyrestudio.lyre"],
      },
    },
  ]);
});

test("Android registers one receiver ahead of Expo's for notification events only", () => {
  const manifest = {
    manifest: { application: [{ receiver: [{ $: { "android:name": "other.Receiver" } }] }] },
  };
  applyAndroidReceiver(applyAndroidReceiver(manifest));
  const receivers = manifest.manifest.application[0].receiver;
  assert.equal(receivers.length, 2);
  const ours = receivers.find((receiver) => receiver.$["android:name"] === ANDROID_RECEIVER);
  assert.equal(ours.$["android:exported"], "false");
  const [filter] = ours["intent-filter"];
  // Expo's own receiver is at -1; findDesignatedBroadcastReceiver picks the highest.
  assert.equal(Number(filter.$["android:priority"]) > -1, true);
  assert.deepEqual(
    filter.action.map((action) => action.$["android:name"]),
    ["expo.modules.notifications.NOTIFICATION_EVENT"],
  );
});

test("writes the extension and Android sources with their Conduit attribution", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "amble-notification-avatars-"));
  try {
    writeExtensionSources(path.join(directory, "ios"), appRoot, options.bundleIdentifier);
    const ios = path.join(directory, "ios", TARGET);
    assert.deepEqual(fs.readdirSync(ios).sort(), [
      `${TARGET}.entitlements`,
      "Info.plist",
      "NotificationAvatars.swift",
      "NotificationSealedPush.swift",
      "NotificationSenderPicture.swift",
      "NotificationService.swift",
      "PrivacyInfo.xcprivacy",
    ]);
    for (const file of [
      "NotificationAvatars.swift",
      "NotificationSealedPush.swift",
      "NotificationSenderPicture.swift",
      "NotificationService.swift",
    ])
      assert.match(
        fs.readFileSync(path.join(ios, file), "utf8"),
        /Hermes Conduit \(MIT, Copyright \(c\) 2026 kaishi00/,
      );
    assert.equal(
      fs.readFileSync(path.join(ios, `${TARGET}.entitlements`), "utf8"),
      extensionEntitlements(options.bundleIdentifier),
    );
    const info = fs.readFileSync(path.join(ios, "Info.plist"), "utf8");
    assert.match(info, /com\.apple\.usernotifications\.service/);
    assert.match(
      info,
      /<key>AmbleNotificationAppGroup<\/key>\s*<string>\$\(AMBLE_NOTIFICATION_APP_GROUP\)<\/string>/,
    );
    writeAndroidSources(path.join(directory, "android"), appRoot);
    const android = path.join(
      directory,
      "android",
      "app",
      "src",
      "main",
      "java",
      "net",
      "lyrestudio",
      "amble",
      "notificationavatars",
    );
    assert.deepEqual(fs.readdirSync(android).sort(), [
      "AmbleNotificationsService.kt",
      "NotificationAvatars.kt",
      "NotificationPushKeys.kt",
      "NotificationSealedPush.kt",
      "NotificationSenderPicture.kt",
    ]);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("the native readers still match where expo-secure-store keeps the key record", () => {
  const root = path.dirname(require.resolve("expo-secure-store/package.json"));
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  const module_ = read("android/src/main/java/expo/modules/securestore/SecureStoreModule.kt");
  assert.match(module_, /SHARED_PREFERENCES_NAME = "SecureStore"/);
  assert.match(module_, /return "\$keychainService-\$key"/);
  assert.match(module_, /UNAUTHENTICATED_KEYSTORE_SUFFIX = "keystoreUnauthenticated"/);
  const encryptor = read(
    "android/src/main/java/expo/modules/securestore/encryptors/AESEncryptor.kt",
  );
  assert.match(encryptor, /return "\$AES_CIPHER:\$baseAlias"/);
  assert.match(read("ios/SecureStoreModule.swift"), /requireAuthentication \? "auth" : "no-auth"/);
  const storage = fs.readFileSync(
    path.join(appRoot, "src/features/navigation/push-encryption/key-storage.native.ts"),
    "utf8",
  );
  assert.match(storage, /SERVICE = "amble-push";\nconst ITEM = "amble-push-keys";/);
});

test("the App Group name matches the one the app looks for", () => {
  assert.equal(appGroupFor("net.lyrestudio.lyre"), "group.net.lyrestudio.lyre");
});

test("the plugin registers its iOS and Android steps", () => {
  const withNotificationAvatars = require("./with-notification-avatars");
  const config = withNotificationAvatars({
    name: "Amble",
    slug: "amble",
    ios: { bundleIdentifier: "net.lyrestudio.lyre" },
    android: { package: "net.lyrestudio.lyre" },
    extra: {},
  });
  assert.equal(typeof config.mods.ios.entitlements, "function");
  assert.equal(typeof config.mods.ios.infoPlist, "function");
  assert.equal(typeof config.mods.ios.xcodeproj, "function");
  assert.equal(typeof config.mods.android.manifest, "function");
  assert.equal(typeof config.mods.android.dangerous, "function");
  assert.equal(config.extra.eas.build.experimental.ios.appExtensions.length, 1);
});
