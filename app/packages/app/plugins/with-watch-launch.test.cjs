const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { gunzipSync } = require("node:zlib");
const withWatchLaunch = require("./with-watch-launch");
const withPasteInput = require("./with-paste-input");

/** Expo's own AppDelegate template, read from the installed package. */
function templateAppDelegate() {
  const archive = gunzipSync(
    fs.readFileSync(path.join(path.dirname(require.resolve("expo/package.json")), "template.tgz")),
  );
  for (let offset = 0; offset + 512 <= archive.length; ) {
    const [name] = archive.toString("utf8", offset, offset + 100).split(String.fromCharCode(0));
    const size = parseInt(archive.toString("utf8", offset + 124, offset + 136), 8) || 0;
    if (name.endsWith("/AppDelegate.swift"))
      return archive.toString("utf8", offset + 512, offset + 512 + size);
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  throw new Error("template AppDelegate not found");
}

/** Runs the real plugins in app.config order and returns what prebuild would write. */
async function generate(options) {
  const { default: withBuildProperties } = require("expo-build-properties/app.plugin.js");
  let config = { name: "Amble", slug: "amble", sdkVersion: "57.0.0", _internal: {} };
  config._internal.projectRoot = path.join(__dirname, "..");
  config = withWatchLaunch(config, options);
  config = withPasteInput(config);
  config = withBuildProperties(config, { ios: { enableSceneSupport: true } });
  const run = async (mod, modResults) =>
    (
      await config.mods.ios[mod]({
        ...config,
        modResults,
        modRequest: { projectRoot: config._internal.projectRoot, platform: "ios" },
      })
    ).modResults;
  const delegate = await run("appDelegate", {
    language: "swift",
    contents: templateAppDelegate(),
  });
  const infoPlist = await run("infoPlist", {});
  return { swift: delegate.contents, infoPlist };
}

test("starts React Native without a screen and lets a later screen take its window", async () => {
  const { swift, infoPlist } = await generate();
  assert.equal(infoPlist.AmbleWatchLaunch, true);
  assert.equal(
    infoPlist.UIApplicationSceneManifest.UISceneConfigurations
      .UIWindowSceneSessionRoleApplication[0].UISceneDelegateClassName,
    "PaseoSceneDelegate",
  );
  // The observer is in place before the launch subscribers that can post to it.
  assert.ok(swift.indexOf("AmbleWatchNeedsRuntime") < swift.indexOf("return super.application"));
  // The existing window is taken before Expo's scene delegate would start a second copy.
  assert.ok(
    swift.indexOf("appDelegate.ambleWindowWithoutScene") <
      swift.indexOf("super.scene(scene, willConnectTo: session"),
  );
  assert.equal(swift.match(/func ambleStartWithoutScene/g).length, 1);
});

test("uses the same notification name as the native watch link", () => {
  const native = fs.readFileSync(
    path.join(__dirname, "..", "modules/amble-watch-companion/ios/AmbleWatchCompanionModule.swift"),
    "utf8",
  );
  assert.match(native, /Notification\.Name\("AmbleWatchNeedsRuntime"\)/);
  assert.match(native, /forInfoDictionaryKey: "AmbleWatchLaunch"/);
});

test("is listed before paste input, in watch and CarPlay builds", () => {
  const config = fs.readFileSync(path.join(__dirname, "..", "app.config.js"), "utf8");
  const launch = config.indexOf("[[withWatchLaunch, {");
  assert.ok(launch > 0 && launch < config.indexOf("      withPasteInput,"));
  assert.match(config, /carPlayEnabled\(process\.env, variant\.name\.endsWith\("Debug"\)\)/);
});

test("a CarPlay build starts React Native for the car without declaring the watch", async () => {
  const { swift, infoPlist } = await generate({ watch: false });
  assert.equal(infoPlist.AmbleWatchLaunch, undefined);
  assert.ok(swift.includes('Notification.Name("AmbleCarPlayNeedsRuntime")'));
  const native = fs.readFileSync(
    path.join(__dirname, "..", "modules/amble-call-platform/ios/AmbleCarPlay.swift"),
    "utf8",
  );
  assert.match(native, /Notification\.Name\("AmbleCarPlayNeedsRuntime"\)/);
});

test("refuses startup code it does not recognise", () => {
  assert.throws(
    () => withWatchLaunch.configureWatchLaunchAppDelegate("class AppDelegate {}"),
    /WATCH_LAUNCH_CONFIGURATION/,
  );
});
