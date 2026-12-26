const { withInfoPlist, withEntitlementsPlist } = require("expo/config-plugins");

// Native call features that need an Apple capability, entitlement or App Review decision. Every
// one is off unless its flag is set (see amble-product.cjs), so a normal store or F-Droid build
// declares nothing here and behaves as before. See docs/implementation/bot-calls-v023.md and
// docs/implementation/calls-locked-and-carplay.md.

const PLATFORM_KEY = "AmbleCallPlatform";
const CARPLAY_ROLE = "CPTemplateApplicationSceneSessionRoleApplication";
// The scene delegate sets this exact Objective-C name in the AmbleCallPlatform pod.
const CARPLAY_DELEGATE = "AmbleCarPlaySceneDelegate";
const CARPLAY_ENTITLEMENT = "com.apple.developer.carplay-voice-based-conversation";

const settingsFor = (options = {}) => ({
  // A CarPlay call must keep going with the phone locked in the car, so CarPlay brings the audio
  // background mode with it (Hermes Conduit declares it too).
  backgroundAudio: options.backgroundAudio === true || options.carplay === true,
  voipPush: options.voipPush === true,
  carplay: options.carplay === true,
});
const anyEnabled = (settings) => settings.backgroundAudio || settings.voipPush || settings.carplay;

function addBackgroundModes(plist, modes) {
  plist.UIBackgroundModes = [...new Set([...(plist.UIBackgroundModes ?? []), ...modes])];
}

/** The CarPlay scene, merged with whichever scene configuration Expo generated. */
function addCarPlayScene(plist) {
  const manifest = plist.UIApplicationSceneManifest ?? {};
  const configurations = manifest.UISceneConfigurations ?? {};
  const existing = Array.isArray(configurations[CARPLAY_ROLE]) ? configurations[CARPLAY_ROLE] : [];
  const entry = {
    UISceneClassName: "CPTemplateApplicationScene",
    UISceneConfigurationName: "AmbleCarPlay",
    UISceneDelegateClassName: CARPLAY_DELEGATE,
  };
  const already = existing.some(
    (configuration) => configuration?.UISceneDelegateClassName === CARPLAY_DELEGATE,
  );
  plist.UIApplicationSceneManifest = {
    ...manifest,
    UIApplicationSupportsMultipleScenes: true,
    UISceneConfigurations: {
      ...configurations,
      [CARPLAY_ROLE]: already ? existing : [...existing, entry],
    },
  };
  return plist;
}

/** The Info.plist a build declares: background modes, the CarPlay scene, and the module's flags. */
function applyCallPlatformInfo(plist, options) {
  const settings = settingsFor(options);
  if (!anyEnabled(settings)) return plist;
  if (settings.backgroundAudio) addBackgroundModes(plist, ["audio"]);
  if (settings.voipPush) addBackgroundModes(plist, ["voip"]);
  if (settings.carplay) addCarPlayScene(plist);
  plist[PLATFORM_KEY] = { ...settings };
  return plist;
}

/** Apple granted CarPlay voice-based conversation for net.lyrestudio.lyre; the production
 * app.config.js declares the entitlement too, and this keeps opt-in debug builds aligned. */
function applyCallPlatformEntitlements(entitlements, options) {
  const settings = settingsFor(options);
  if (settings.carplay) entitlements[CARPLAY_ENTITLEMENT] = true;
  return entitlements;
}

module.exports = function withCallPlatform(config, options = {}) {
  const settings = settingsFor(options);
  if (!anyEnabled(settings)) return config;
  const withInfo = withInfoPlist(config, (mod) => {
    applyCallPlatformInfo(mod.modResults, settings);
    return mod;
  });
  if (!settings.carplay) return withInfo;
  return withEntitlementsPlist(withInfo, (mod) => {
    applyCallPlatformEntitlements(mod.modResults, settings);
    return mod;
  });
};

module.exports.applyCallPlatformInfo = applyCallPlatformInfo;
module.exports.applyCallPlatformEntitlements = applyCallPlatformEntitlements;
module.exports.CARPLAY_DELEGATE = CARPLAY_DELEGATE;
module.exports.CARPLAY_ENTITLEMENT = CARPLAY_ENTITLEMENT;
module.exports.PLATFORM_KEY = PLATFORM_KEY;
