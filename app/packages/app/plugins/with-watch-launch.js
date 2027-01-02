const { withAppDelegate, withInfoPlist } = require("expo/config-plugins");

// React Native normally starts when a phone screen connects. A message from the watch, or the
// car opening Amble, can launch the app with no phone screen, so the app delegate starts it then,
// and a screen that arrives later takes that window instead of starting a second copy.
//
// List this plugin before with-paste-input: Expo runs a later-listed plugin's changes first,
// and these changes apply to the scene delegate that plugin and Expo's scene support produce.

const MARKER = "func ambleStartWithoutScene()";
const FACTORY = "    reactNativeFactory = factory\n";
// Posted by the watch link and by the CarPlay scene delegate.
const START_REQUESTS = ["AmbleWatchNeedsRuntime", "AmbleCarPlayNeedsRuntime"];
const SCENE_START = "    super.scene(scene, willConnectTo: session, options: connectionOptions)\n";

const APP_DELEGATE_EXTENSION = `
extension AppDelegate {
  /// Starts React Native for a launch with no screen. Does nothing once it has a window.
  func ambleStartWithoutScene() {
    guard window == nil, let factory = reactNativeFactory else { return }
    let headless = UIWindow(frame: UIScreen.main.bounds)
    window = headless
    ambleWindowWithoutScene = headless
    factory.startReactNative(
      withModuleName: reactNativeFactoryModuleName, in: headless, launchOptions: nil)
    PasteInputModule.setup(factory.rootViewFactory)
  }
}
`;

const ADOPT = `    if let windowScene = scene as? UIWindowScene,
      let appDelegate = UIApplication.shared.delegate as? AppDelegate,
      let existing = appDelegate.ambleWindowWithoutScene {
      // React Native already runs: show its window.
      window = existing
      existing.windowScene = windowScene
      existing.frame = windowScene.coordinateSpace.bounds
      existing.makeKeyAndVisible()
      if !connectionOptions.urlContexts.isEmpty {
        self.scene(scene, openURLContexts: connectionOptions.urlContexts)
      }
      for activity in connectionOptions.userActivities { self.scene(scene, continue: activity) }
      return
    }
`;

function once(contents, search, replacement) {
  if (contents.split(search).length !== 2)
    throw new Error("WATCH_LAUNCH_CONFIGURATION: The app's startup code is not the expected one.");
  return contents.replace(search, () => replacement);
}

function configureWatchLaunchAppDelegate(contents) {
  if (contents.includes(MARKER)) return contents;
  let next = once(
    contents,
    FACTORY,
    `${FACTORY}${START_REQUESTS.map(
      (name) => `    NotificationCenter.default.addObserver(
      forName: Notification.Name("${name}"), object: nil, queue: .main
    ) { [weak self] _ in
      MainActor.assumeIsolated { self?.ambleStartWithoutScene() }
    }
`,
    ).join("")}`,
  );
  next = once(
    next,
    "  var reactNativeFactory: RCTReactNativeFactory?\n",
    "  var reactNativeFactory: RCTReactNativeFactory?\n  var ambleWindowWithoutScene: UIWindow?\n",
  );
  next = once(next, SCENE_START, `${ADOPT}${SCENE_START}`);
  return `${next.trimEnd()}\n${APP_DELEGATE_EXTENSION}`;
}

function withWatchLaunch(config, { watch = true } = {}) {
  const withDelegate = withAppDelegate(config, (modConfig) => {
    if (modConfig.modResults.language !== "swift")
      throw new Error("WATCH_LAUNCH_CONFIGURATION: A Swift AppDelegate is required.");
    modConfig.modResults.contents = configureWatchLaunchAppDelegate(modConfig.modResults.contents);
    return modConfig;
  });
  // Tells the watch link it may ask for the start; a build without the watch app never listens.
  if (!watch) return withDelegate;
  return withInfoPlist(withDelegate, (modConfig) => {
    modConfig.modResults.AmbleWatchLaunch = true;
    return modConfig;
  });
}

module.exports = withWatchLaunch;
module.exports.configureWatchLaunchAppDelegate = configureWatchLaunchAppDelegate;
