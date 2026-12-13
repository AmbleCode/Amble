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

test("every flag defaults off and a normal build is unchanged", () => {
  const { applyAmbleIdentity } = require("../amble-product.cjs");
  const withCallPlatform = require("./with-call-platform");
  const input = () => ({
    expo: { name: "Amble", plugins: ["expo-router"], ios: {}, android: {}, extra: {} },
  });
  const plain = applyAmbleIdentity(input(), {}).expo;
  assert.deepEqual(plain.plugins, ["expo-router"]);
  assert.equal(plain.extra.ambleCallBackgroundAudio, false);
  assert.equal(plain.extra.ambleBotCallPush, false);
  assert.equal(plain.extra.ambleCarPlay, false);

  const all = applyAmbleIdentity(input(), {
    LYRE_CALL_BACKGROUND_AUDIO: "1",
    LYRE_BOT_CALL_PUSH: "1",
    LYRE_CARPLAY: "1",
  }).expo;
  assert.deepEqual(all.plugins.at(-1), [
    withCallPlatform,
    { backgroundAudio: true, voipPush: true, carplay: true },
  ]);
  assert.equal(all.extra.ambleCallBackgroundAudio, true);
  assert.equal(all.extra.ambleBotCallPush, true);
  assert.equal(all.extra.ambleCarPlay, true);
});
