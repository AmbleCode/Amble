const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const {
  applyAmbleIdentity,
  isValidAmblePlayVersionCode,
  MIN_REVIEWED_LYRE_PLAY_VERSION_CODE,
} = require("./amble-product.cjs");
const { getConfig } = require("@expo/config");
const { version, androidVersionCode } = require("./amble-version.json");

const PASEO_EXPO_PROJECT_ID = "0e7f65ce-0367-46c8-a238-2b65963d235a";
// The `lyre-foundation` project in Amble's Expo organisation. Push tokens are issued for it.
const AMBLE_EAS = { projectId: "9f09b82c-5500-4e5a-8b90-7c37f5a83e0c" };

test("Expo loads the Amble identity from the actual application configuration", () => {
  const { exp } = getConfig(__dirname, { skipSDKVersionRequirement: true });
  assert.match(exp.name, /^Amble(?: Debug)?$/);
  assert.equal(exp.version, version);
  // Foundation releases share one display version without advancing the legacy shell.
  // The release version in desktop/package.json is an owner decision.
  assert.ok(require("../desktop/package.json").version);
  // Rebranding the visible version must not downgrade native installation counters.
  const native = require("./native-release-version").getNativeReleaseVersion(
    require("./package.json").version,
  );
  const production = (process.env.APP_VARIANT ?? "production") === "production";
  assert.equal(
    exp.android.versionCode,
    production && process.env.PASEO_FDROID_BUILD !== "1"
      ? androidVersionCode
      : native.androidVersionCode,
  );
  assert.ok(isValidAmblePlayVersionCode(androidVersionCode));
  const buildProperties = exp.plugins.find(
    (plugin) => Array.isArray(plugin) && plugin[0] === "expo-build-properties",
  );
  assert.equal(buildProperties[1].android.enableMinifyInReleaseBuilds, production);
  assert.equal(exp.ios.buildNumber, native.iosBuildNumber);
  assert.deepEqual(exp.scheme, ["amble", "amble-foundation", "lyre", "lyre-foundation"]);
  assert.equal(
    exp.ios.bundleIdentifier,
    exp.name.endsWith("Debug") ? "net.lyrestudio.lyre.debug" : "net.lyrestudio.lyre",
  );
  assert.equal(
    exp.android.package,
    exp.name.endsWith("Debug") ? "net.lyrestudio.lyre.debug" : "net.lyrestudio.lyre",
  );
  assert.equal(exp.owner, undefined);
  assert.deepEqual(exp.extra.eas, AMBLE_EAS);
  // The web build passes options to expo-router, so the entry may be a name or a [name, options] pair.
  assert.ok(
    exp.plugins.some((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) === "expo-router"),
  );
  assert.ok(exp.plugins.includes("expo-apple-authentication"));
  assert.equal(exp.ios.usesAppleSignIn, true);
  assert.match(exp.ios.infoPlist.NSLocalNetworkUsageDescription, /^Amble /);
  assert.doesNotMatch(exp.ios.infoPlist.NSLocalNetworkUsageDescription, /paseo/i);
  // Bonjour is a compatibility identifier shared with already paired hosts.
  assert.deepEqual(exp.ios.infoPlist.NSBonjourServices, ["_originai._tcp"]);
  assert.equal(
    exp.plugins.some((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) === "expo-iap"),
    process.env.PASEO_FDROID_BUILD !== "1",
  );
});

test("localizes system permission prompts for every supported language", () => {
  const { exp } = getConfig(__dirname, { skipSDKVersionRequirement: true });
  const locales = exp.locales;
  assert.equal(Object.keys(locales).length, 16);
  const required = [
    "app_name",
    "CFBundleDisplayName",
    "NSCameraUsageDescription",
    "NSMicrophoneUsageDescription",
    "NSLocationWhenInUseUsageDescription",
    "NSLocalNetworkUsageDescription",
  ];
  for (const [locale, relativePath] of Object.entries(locales)) {
    const copy = JSON.parse(fs.readFileSync(path.resolve(__dirname, relativePath), "utf8"));
    for (const key of required) {
      assert.equal(typeof copy[key], "string", `${locale} ${key}`);
      assert.ok(copy[key].trim().length > 0, `${locale} ${key}`);
    }
    assert.equal(copy.app_name, "Amble");
    assert.equal(copy.CFBundleDisplayName, "Amble");
  }
  const german = JSON.parse(fs.readFileSync(path.resolve(__dirname, locales.de), "utf8"));
  assert.match(german.NSCameraUsageDescription, /Amble/);
  assert.notEqual(
    german.NSCameraUsageDescription,
    exp.ios.infoPlist.NSMicrophoneUsageDescription,
  );
});

test("Amble Play counter uses its reviewed floor independently of upstream native versions", () => {
  assert.equal(MIN_REVIEWED_LYRE_PLAY_VERSION_CODE, 9004);
  assert.equal(isValidAmblePlayVersionCode(9004), true);
  assert.equal(isValidAmblePlayVersionCode(2_100_000_000), true);
  for (const code of [9003, 9003.5, "9004", -1, 2_100_000_001, Number.NaN]) {
    assert.equal(isValidAmblePlayVersionCode(code), false);
  }
});

test("Android keeps the Firebase file only when it exists, iOS never does", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "amble-gs-"));
  try {
    fs.writeFileSync(path.join(dir, "google-services.json"), "{}");
    const input = (androidFile) => ({
      expo: {
        name: "Amble",
        ios: { googleServicesFile: "ios.plist" },
        android: { package: "x", googleServicesFile: androidFile },
        extra: { eas: {} },
      },
    });
    const present = applyAmbleIdentity(input("google-services.json"), {}, dir).expo;
    assert.equal(present.android.googleServicesFile, "google-services.json");
    assert.equal(present.ios.googleServicesFile, undefined);
    const missing = applyAmbleIdentity(input("absent.json"), {}, dir).expo;
    assert.equal("googleServicesFile" in missing.android, false);
    const unset = applyAmbleIdentity(input(undefined), {}, dir).expo;
    assert.equal("googleServicesFile" in unset.android, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

for (const development of [false, true]) {
  test(`foundation identity isolates ownership and preserves capabilities (${development})`, () => {
    const plugins = ["expo-router", ["expo-camera", { cameraPermission: "Scan" }]];
    const permissions = ["CAMERA", "RECORD_AUDIO"];
    const input = {
      expo: {
        name: development ? "Paseo Debug" : "Paseo",
        owner: "getpaseo",
        scheme: "paseo",
        plugins,
        ios: {
          bundleIdentifier: "sh.paseo",
          googleServicesFile: "upstream.plist",
          supportsTablet: true,
        },
        android: { package: "sh.paseo", googleServicesFile: "upstream.json", permissions },
        extra: { eas: { projectId: "upstream" }, router: {}, fdroidBuild: false },
      },
    };
    const before = JSON.stringify(input);
    const result = applyAmbleIdentity(input).expo;
    assert.equal(result.name, development ? "Amble Debug" : "Amble");
    assert.equal(result.ios.bundleIdentifier, `net.lyrestudio.lyre${development ? ".debug" : ""}`);
    assert.equal(
      result.android.package,
      development ? "net.lyrestudio.lyre.debug" : "net.lyrestudio.lyre",
    );
    assert.equal(result.owner, undefined);
    assert.deepEqual(result.extra.eas, AMBLE_EAS);
    assert.equal(result.ios.googleServicesFile, undefined);
    assert.equal(result.android.googleServicesFile, undefined);
    assert.equal(result.plugins, plugins);
    assert.equal(result.android.permissions, permissions);
    assert.deepEqual(result.scheme, ["amble", "amble-foundation", "lyre", "lyre-foundation"]);
    assert.equal(result.ios.supportsTablet, true);
    assert.equal(JSON.stringify(input), before);
  });
}

test("the build carries only an Amble Expo project ID, never an inherited one", () => {
  const upstream = {
    expo: {
      name: "Paseo",
      ios: {},
      android: {},
      extra: { eas: { projectId: PASEO_EXPO_PROJECT_ID }, router: {} },
    },
  };
  assert.deepEqual(applyAmbleIdentity(upstream, {}).expo.extra, {
    router: {},
    ambleBotCallsEnabled: false,
    eas: AMBLE_EAS,
  });
  const { exp } = getConfig(__dirname, { skipSDKVersionRequirement: true });
  assert.deepEqual(exp.extra.eas, AMBLE_EAS);
  assert.ok(!JSON.stringify(exp).includes(PASEO_EXPO_PROJECT_ID));
});

test("preview media purpose strings survive actual Expo configuration; location is when-in-use only", () => {
  const { exp } = getConfig(__dirname, { skipSDKVersionRequirement: true });
  const optionsFor = (name) =>
    exp.plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === name)?.[1];
  const microphone = exp.ios.infoPlist.NSMicrophoneUsageDescription;
  assert.match(
    microphone,
    /voice input, videos you record to send, and app previews you explicitly approve/,
  );
  assert.equal(optionsFor("expo-audio").microphonePermission, microphone);
  if (process.env.PASEO_FDROID_BUILD !== "1") {
    assert.match(
      optionsFor("expo-camera").cameraPermission,
      /pairing QR codes, photos and videos you take to send, and app previews you explicitly approve/,
    );
  }
  // App previews may ask for location while in use (phone preview access, 2026-11-25). Never always-on.
  assert.deepEqual(
    Object.keys(exp.ios.infoPlist).filter((key) => key.startsWith("NSLocation")),
    ["NSLocationWhenInUseUsageDescription"],
  );
  assert.match(
    exp.ios.infoPlist.NSLocationWhenInUseUsageDescription,
    /app previews you explicitly approve/,
  );
});

test("the iOS build does not request the audio background mode (App Review 2.5.4)", () => {
  const { exp } = getConfig(__dirname, { skipSDKVersionRequirement: true });
  const audio = exp.plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === "expo-audio");
  assert.equal(audio[1].enableBackgroundPlayback, false);
});

test("watch live calls are a build flag, off by default, with no iOS background mode", () => {
  const { exp } = getConfig(__dirname, { skipSDKVersionRequirement: true });
  assert.equal(exp.extra.ambleWatchLiveCallsEnabled, process.env.LYRE_WATCH_LIVE_CALLS === "1");
  if (!process.env.LYRE_WATCH_LIVE_CALLS) assert.equal(exp.extra.ambleWatchLiveCallsEnabled, false);
  assert.equal(exp.ios.infoPlist.UIBackgroundModes, undefined);
  assert.doesNotMatch(JSON.stringify(exp.ios), /voip|aps-environment|callkit/i);
});
