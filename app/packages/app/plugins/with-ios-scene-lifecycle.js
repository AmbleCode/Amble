const fs = require("node:fs");
const path = require("node:path");
const { withAppDelegate, withInfoPlist } = require("expo/config-plugins");

const sceneClass = "$(PRODUCT_MODULE_NAME).AmbleSceneDelegate";
const sceneTemplate = fs.readFileSync(
  path.join(__dirname, "ios-scene-lifecycle", "AmbleSceneDelegate.swift"),
  "utf8",
);

function configureSceneAppDelegate(contents) {
  if (contents.includes("class AmbleSceneDelegate: UIResponder, UIWindowSceneDelegate")) {
    return contents;
  }
  const startup =
    /#if os\(iOS\) \|\| os\(tvOS\)\n    window = UIWindow\(frame: UIScreen\.main\.bounds\)[\s\S]*?\n#endif/;
  const match = contents.match(startup);
  if (
    !match ||
    !contents.includes("  var window: UIWindow?") ||
    !match[0].includes("factory.startReactNative(")
  ) {
    throw new Error("Scene lifecycle requires the supported Expo Swift startup template");
  }
  const sceneStartup = match[0].replace(
    "window = UIWindow(frame: UIScreen.main.bounds)",
    "window = UIWindow(windowScene: windowScene)\n    appDelegate.window = window",
  );
  return (
    contents
      .replace(
        "  var window: UIWindow?",
        "  var window: UIWindow?\n  var ambleLaunchOptions: [UIApplication.LaunchOptionsKey: Any]?",
      )
      .replace(startup, "    ambleLaunchOptions = launchOptions")
      .trimEnd() +
    "\n\n" +
    sceneTemplate.replace("/* AMBLE_REACT_NATIVE_START */", sceneStartup)
  );
}

function configureSceneManifest(infoPlist) {
  const existing = infoPlist.UIApplicationSceneManifest;
  if (
    existing &&
    existing.UISceneConfigurations?.UIWindowSceneSessionRoleApplication?.[0]
      ?.UISceneDelegateClassName !== sceneClass
  ) {
    throw new Error("Scene lifecycle refuses to replace an existing scene configuration");
  }
  return {
    ...infoPlist,
    UIApplicationSceneManifest: {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: "Amble",
            UISceneDelegateClassName: sceneClass,
          },
        ],
      },
    },
  };
}

module.exports = function withIosSceneLifecycle(config) {
  config = withInfoPlist(config, (mod) => {
    mod.modResults = configureSceneManifest(mod.modResults);
    return mod;
  });
  return withAppDelegate(config, (mod) => {
    if (mod.modResults.language !== "swift") {
      throw new Error("Scene lifecycle requires a Swift AppDelegate");
    }
    mod.modResults.contents = configureSceneAppDelegate(mod.modResults.contents);
    return mod;
  });
};
module.exports.configureSceneAppDelegate = configureSceneAppDelegate;
module.exports.configureSceneManifest = configureSceneManifest;
