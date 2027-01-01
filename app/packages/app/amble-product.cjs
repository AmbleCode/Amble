// Amble-authored foundation identity. Upstream implementation and attribution remain intact.
const fs = require("node:fs");
const path = require("node:path");
const { version } = require("./amble-version.json");
const MIN_REVIEWED_LYRE_PLAY_VERSION_CODE = 9004;

function isValidAmblePlayVersionCode(code) {
  return (
    Number.isSafeInteger(code) &&
    code >= MIN_REVIEWED_LYRE_PLAY_VERSION_CODE &&
    code <= 2_100_000_000
  );
}

// Amble's own Expo project (@lyrestudiodev/lyre-foundation). The phone needs its ID to get a push
// token. It is a public identifier, not a secret. It replaces upstream's ID, which never ships.
const AMBLE_EXPO_PROJECT_ID = "9f09b82c-5500-4e5a-8b90-7c37f5a83e0c";

// No Amble feature plays audio in the background. expo-audio adds the iOS "audio" background mode
// (and an Android media foreground service) by default, which App Review rejects under 2.5.4.
function withoutBackgroundAudio(plugins) {
  const hasAudio = plugins?.some((plugin) => Array.isArray(plugin) && plugin[0] === "expo-audio");
  if (!hasAudio) return plugins;
  return plugins.map((plugin) =>
    Array.isArray(plugin) && plugin[0] === "expo-audio"
      ? [plugin[0], { ...plugin[1], enableBackgroundPlayback: false }]
      : plugin,
  );
}

// Siri "Call a Bot" (docs/implementation/bot-calls-v023.md). Normal mobile releases set
// LYRE_BOT_CALLS=1. LYRE_BOT_CALLKIT stays off: it adds the system call screen and the voip and
// audio background modes, which App Review may refuse, and CallKit is not offered in China.
function withBotCallsWhenEnabled(plugins, env) {
  if (env.LYRE_BOT_CALLS !== "1") return plugins;
  const withBotCalls = require("./plugins/with-bot-calls");
  return [...(plugins ?? []), [withBotCalls, { callKit: env.LYRE_BOT_CALLKIT === "1" }]];
}

// Apple granted Amble the CarPlay voice-based conversation entitlement for the production App ID
// (net.lyrestudio.lyre), so ordinary production builds declare it and the CarPlay scene by default.
// Debug builds use a separate App ID and stay opt-in until that App ID has the capability too.
// LYRE_CARPLAY=0 turns CarPlay off in a production build; LYRE_CARPLAY=1 turns it on elsewhere.
function carPlayEnabled(env, development) {
  if (env.LYRE_CARPLAY === "0") return false;
  return env.LYRE_CARPLAY === "1" || !development;
}

// Calls that keep going with the screen locked, a Bot waking a closed phone, and CarPlay all need
// an Apple capability or review decision. Background audio and VoIP push default off;
// LYRE_BOT_CALLKIT already covers its own CallKit build, and LYRE_CALL_BACKGROUND_AUDIO adds the
// audio keepalive for a call in progress. CarPlay defaults on for production (entitlement granted).
function withCallPlatformWhenEnabled(plugins, env, development) {
  const options = {
    backgroundAudio: env.LYRE_CALL_BACKGROUND_AUDIO === "1",
    voipPush: env.LYRE_BOT_CALL_PUSH === "1",
    carplay: carPlayEnabled(env, development),
  };
  if (!options.backgroundAudio && !options.voipPush && !options.carplay) return plugins;
  const withCallPlatform = require("./plugins/with-call-platform");
  // First in the list, so its Info.plist mod runs last and adds the CarPlay scene to the scene
  // manifest Expo writes. Run earlier, expo-build-properties refuses the manifest it finds.
  return [[withCallPlatform, options], ...(plugins ?? [])];
}

// Android phone alerts need Amble's own Firebase file inside the app. Upstream's file never ships, so keep
// the setting only when it names a file that exists (app.config.js resolves .secrets/google-services.*.json).
function existingGoogleServicesFile(file, baseDir) {
  if (typeof file !== "string" || file.length === 0) return undefined;
  return fs.existsSync(path.resolve(baseDir, file)) ? file : undefined;
}

function applyAmbleIdentity(config, env = process.env, baseDir = __dirname) {
  const { owner: _owner, ...expo } = config.expo;
  const { eas: _eas, ...extra } = expo.extra;
  const development = expo.name.endsWith("Debug");
  const iosBundleIdentifier = development ? "net.lyrestudio.lyre.debug" : "net.lyrestudio.lyre";
  // Use the owner's registered store identity in production and keep debug data isolated.
  const androidPackageId = development ? "net.lyrestudio.lyre.debug" : "net.lyrestudio.lyre";
  const { googleServicesFile: _iosServices, ...ios } = expo.ios;
  const { googleServicesFile: androidServices, ...android } = expo.android;
  const androidServicesFile = existingGoogleServicesFile(androidServices, baseDir);
  return {
    ...config,
    expo: {
      ...expo,
      plugins: withCallPlatformWhenEnabled(
        withBotCallsWhenEnabled(withoutBackgroundAudio(expo.plugins), env),
        env,
        development,
      ),
      name: development ? "Amble Debug" : "Amble",
      version,
      slug: "lyre-foundation",
      // Keep both schemes during the branding cutover: new pairing links use
      // `lyre`, while existing Amble Foundation agent links use `amble-foundation`.
      scheme: ["amble", "amble-foundation", "lyre", "lyre-foundation"],
      ios: { ...ios, bundleIdentifier: iosBundleIdentifier },
      android: {
        ...android,
        package: androidPackageId,
        ...(androidServicesFile ? { googleServicesFile: androidServicesFile } : {}),
      },
      extra: {
        ...extra,
        ambleBotCallsEnabled: env.LYRE_BOT_CALLS === "1",
        // Calls a Bot can wake or continue without the app open. All off by default.
        ambleCallBackgroundAudio: env.LYRE_CALL_BACKGROUND_AUDIO === "1",
        ambleBotCallPush: env.LYRE_BOT_CALL_PUSH === "1",
        ambleCarPlay: carPlayEnabled(env, development),
        eas: { projectId: AMBLE_EXPO_PROJECT_ID },
      },
    },
  };
}

// Play takes each version code once per app, across the phone and Wear OS releases, so the watch
// uses its own range above every phone code.
const WEAR_VERSION_OFFSET = 1_000_000_000;

function wearVersionCode(phoneVersionCode) {
  if (
    !Number.isSafeInteger(phoneVersionCode) ||
    phoneVersionCode <= 0 ||
    phoneVersionCode >= WEAR_VERSION_OFFSET
  )
    throw new Error("WEAR_CONFIGURATION: A release Android versionCode is required.");
  return WEAR_VERSION_OFFSET + phoneVersionCode;
}

module.exports = {
  carPlayEnabled,
  WEAR_VERSION_OFFSET,
  wearVersionCode,
  applyAmbleIdentity,
  isValidAmblePlayVersionCode,
  MIN_REVIEWED_LYRE_PLAY_VERSION_CODE,
};
