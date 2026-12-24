const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  applyCallPlatformInfo,
  applyCallPlatformEntitlements,
  CARPLAY_DELEGATE,
  CARPLAY_ENTITLEMENT,
} = require("./with-call-platform");

const settings = (overrides = {}) => ({
  backgroundAudio: false,
  voipPush: false,
  carplay: false,
  ...overrides,
});

test("a build with no flag declares nothing", () => {
  const plist = { UIBackgroundModes: ["fetch"] };
  assert.deepEqual(applyCallPlatformInfo(plist, settings()), { UIBackgroundModes: ["fetch"] });
  assert.deepEqual(applyCallPlatformEntitlements({}, settings()), {});
});

test("locked-screen call audio adds only the audio background mode", () => {
  assert.deepEqual(applyCallPlatformInfo({}, settings({ backgroundAudio: true })), {
    UIBackgroundModes: ["audio"],
    AmbleCallPlatform: settings({ backgroundAudio: true }),
  });
});

test("incoming call push adds the voip mode and keeps existing modes", () => {
  assert.deepEqual(
    applyCallPlatformInfo({ UIBackgroundModes: ["audio"] }, settings({ voipPush: true })),
    {
      UIBackgroundModes: ["audio", "voip"],
      AmbleCallPlatform: settings({ voipPush: true }),
    },
  );
});

test("CarPlay adds one scene and the voice-conversation entitlement", () => {
  const plist = applyCallPlatformInfo(
    {
      UIApplicationSceneManifest: {
        UIApplicationSupportsMultipleScenes: true,
        UISceneConfigurations: {
          UIWindowSceneSessionRoleApplication: [{ UISceneConfigurationName: "Default" }],
        },
      },
    },
    settings({ carplay: true }),
  );
  const manifest = plist.UIApplicationSceneManifest;
  const carPlay = manifest.UISceneConfigurations.CPTemplateApplicationSceneSessionRoleApplication;
  assert.equal(carPlay.length, 1);
  assert.equal(carPlay[0].UISceneClassName, "CPTemplateApplicationScene");
  assert.equal(carPlay[0].UISceneDelegateClassName, CARPLAY_DELEGATE);
  assert.equal(carPlay[0].UISceneConfigurationName, "AmbleCarPlay");
  // Expo's own window scene configuration survives.
  assert.deepEqual(manifest.UISceneConfigurations.UIWindowSceneSessionRoleApplication, [
    { UISceneConfigurationName: "Default" },
  ]);
  assert.deepEqual(applyCallPlatformEntitlements({}, settings({ carplay: true })), {
    [CARPLAY_ENTITLEMENT]: true,
  });
});

test("running the plugin twice keeps one CarPlay scene", () => {
  const once = applyCallPlatformInfo({}, settings({ carplay: true }));
  const twice = applyCallPlatformInfo(once, settings({ carplay: true }));
  assert.equal(
    twice.UIApplicationSceneManifest.UISceneConfigurations
      .CPTemplateApplicationSceneSessionRoleApplication.length,
    1,
  );
});

test("production wires CarPlay by default now the entitlement is granted; other flags stay off", () => {
  const { applyAmbleIdentity } = require("../amble-product.cjs");
  const withCallPlatform = require("./with-call-platform");
  const input = () => ({
    expo: { name: "Amble", plugins: ["expo-router"], ios: {}, android: {}, extra: {} },
  });
  const plain = applyAmbleIdentity(input(), {}).expo;
  assert.deepEqual(plain.plugins, [
    [withCallPlatform, { backgroundAudio: false, voipPush: false, carplay: true }],
    "expo-router",
  ]);
  assert.equal(plain.extra.ambleCallBackgroundAudio, false);
  assert.equal(plain.extra.ambleBotCallPush, false);
  assert.equal(plain.extra.ambleCarPlay, true);
  // A production build can still turn CarPlay off explicitly.
  const off = applyAmbleIdentity(input(), { AMBLE_CARPLAY: "0" }).expo;
  assert.deepEqual(off.plugins, ["expo-router"]);
  assert.equal(off.extra.ambleCarPlay, false);
  // The debug App ID is separate until its own capability is enabled.
  const debug = applyAmbleIdentity(
    { expo: { name: "Amble Debug", plugins: ["expo-router"], ios: {}, android: {}, extra: {} } },
    {},
  ).expo;
  assert.deepEqual(debug.plugins, ["expo-router"]);
  assert.equal(debug.extra.ambleCarPlay, false);

  const all = applyAmbleIdentity(input(), {
    AMBLE_CALL_BACKGROUND_AUDIO: "1",
    AMBLE_BOT_CALL_PUSH: "1",
    AMBLE_CARPLAY: "1",
  }).expo;
  assert.deepEqual(all.plugins[0], [
    withCallPlatform,
    { backgroundAudio: true, voipPush: true, carplay: true },
  ]);
  assert.equal(all.extra.ambleCallBackgroundAudio, true);
  assert.equal(all.extra.ambleBotCallPush, true);
  assert.equal(all.extra.ambleCarPlay, true);
});

test("the CarPlay Swift sources keep MIT attribution and the template rules", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const ios = path.resolve(__dirname, "../modules/amble-call-platform/ios");
  for (const file of [
    "AmbleCarPlay.swift",
    "CarPlayBrowseTemplates.swift",
    "CarPlayEarcons.swift",
    "CarPlaySynthesizedTone.swift",
    "CarPlayVoiceArtwork.swift",
    "CarPlayVoiceStateMapping.swift",
    "CarPlayVoiceTemplateFactory.swift",
  ]) {
    const source = fs.readFileSync(path.join(ios, file), "utf8");
    assert.match(source, /Copyright \(c\) 2026 kaishi00 \(MIT\)/, file);
  }
  const coordinator = fs.readFileSync(path.join(ios, "AmbleCarPlay.swift"), "utf8");
  assert.match(coordinator, /@objc\(AmbleCarPlaySceneDelegate\)/);
  assert.match(coordinator, /CPVoiceControlTemplate/);
  assert.match(coordinator, /didDisconnectInterfaceController/);
  assert.match(coordinator, /carPlay\.connect\(interfaceController\)/);
  const factory = fs.readFileSync(path.join(ios, "CarPlayVoiceTemplateFactory.swift"), "utf8");
  assert.match(factory, /#available\(iOS 26\.4, \*\)/);
  assert.match(factory, /case \.ready, \.error:[\s\S]*?\[\.listen, \.home\]/);
  assert.match(factory, /return \[\.stop, \.end\]/);
  assert.match(factory, /return \[\.mute, \.end\]/);
  const snapshot = fs.readFileSync(path.join(ios, "AmbleCarPlaySnapshot.swift"), "utf8");
  assert.match(snapshot, /prefix\(12\)/);
  assert.match(snapshot, /prefix\(11\)/);
  const module = fs.readFileSync(path.join(ios, "AmbleCallPlatformModule.swift"), "utf8");
  assert.match(module, /"onCarPlayAction"/);
  assert.match(module, /setCarPlaySnapshot/);
  assert.match(module, /carPlayPreferences/);
  // The production app config names the granted entitlement for its real App ID.
  const config = fs.readFileSync(path.resolve(__dirname, "../app.config.js"), "utf8");
  assert.match(config, /com\.apple\.developer\.carplay-voice-based-conversation/);
});

test("a production build with CarPlay applies the entitlement and scene to its plist", () => {
  const { applyAmbleIdentity } = require("../amble-product.cjs");
  const withCallPlatform = require("./with-call-platform");
  const configured = applyAmbleIdentity(
    {
      expo: {
        name: "Amble",
        plugins: ["expo-router"],
        ios: { bundleIdentifier: "net.lyrestudio.lyre" },
        android: {},
        extra: {},
      },
    },
    {},
  ).expo;
  const entry = configured.plugins.find(
    (plugin) => Array.isArray(plugin) && plugin[0] === withCallPlatform,
  );
  assert.equal(configured.ios.bundleIdentifier, "net.lyrestudio.lyre");
  assert.ok(entry, "production includes the call-platform plugin by default");
  const entitlements = applyCallPlatformEntitlements({}, entry[1]);
  assert.equal(entitlements[CARPLAY_ENTITLEMENT], true);
  const plist = applyCallPlatformInfo({}, entry[1]);
  assert.equal(plist.AmbleCallPlatform.carplay, true);
  assert.equal(
    plist.UIApplicationSceneManifest.UISceneConfigurations
      .CPTemplateApplicationSceneSessionRoleApplication[0].UISceneDelegateClassName,
    CARPLAY_DELEGATE,
  );
});

test("CarPlay brings the audio background mode so a locked phone keeps the call going", () => {
  const plist = applyCallPlatformInfo({}, settings({ carplay: true }));
  assert.deepEqual(plist.UIBackgroundModes, ["audio"]);
  assert.equal(plist.AmbleCallPlatform.backgroundAudio, true);
});
