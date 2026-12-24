const assert = require("node:assert/strict");
const { test } = require("node:test");
const { configureSceneAppDelegate, configureSceneManifest } = require("./with-ios-scene-lifecycle");
const { configurePasteInputAppDelegate } = require("./with-paste-input");

const template = `import Expo
public class AppDelegate: ExpoAppDelegate {
  var window: UIWindow?
  var reactNativeFactory: RCTReactNativeFactory?
  public override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let factory = ExpoReactNativeFactory(delegate: delegate)
    reactNativeFactory = factory
    bindReactNativeFactory(factory)
#if os(iOS) || os(tvOS)
    window = UIWindow(frame: UIScreen.main.bounds)
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)
#endif
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }
}
`;

test("moves the existing React startup to the connecting scene, retaining factory ownership", () => {
  const result = configureSceneAppDelegate(template);
  const [application, scene] = result.split("class AmbleSceneDelegate:");
  assert.ok(application.includes("bindReactNativeFactory(factory)"));
  assert.ok(application.includes("ambleLaunchOptions = launchOptions"));
  assert.ok(!application.includes("factory.startReactNative"));
  assert.ok(!result.includes("UIWindow(frame: UIScreen.main.bounds)"));
  assert.ok(scene.includes("UIWindow(windowScene: windowScene)"));
  assert.equal(result.match(/factory.startReactNative/g).length, 1);
  assert.ok(
    scene.indexOf("forwardConnections(connectionOptions)\n#if") <
      scene.indexOf("factory.startReactNative"),
  );
  assert.ok(scene.includes("appDelegate.window = window"));
  assert.equal(configureSceneAppDelegate(result), result);
});

// The branch runs Expo SDK 57, whose own scene delegate replaces this plugin's wiring; the earlier
// paste-input plugin requires it
test(
  "paste-input composes with the legacy scene plugin",
  { todo: "superseded by Expo SDK 57 scene support" },
  () => {
    const pasteFirst = configureSceneAppDelegate(configurePasteInputAppDelegate(template));
    const sceneFirst = configurePasteInputAppDelegate(configureSceneAppDelegate(template));
    assert.equal(pasteFirst, sceneFirst);
    assert.equal(pasteFirst.match(/PasteInputModule.setup/g).length, 1);
    assert.ok(
      pasteFirst.indexOf("PasteInputModule.setup") > pasteFirst.indexOf("factory.startReactNative"),
    );
  },
);

test("declares a single concrete window scene without altering login or other plist keys", () => {
  const original = { CFBundleURLTypes: [{ CFBundleURLSchemes: ["amble"] }], unrelated: true };
  const configured = configureSceneManifest(original);
  assert.deepEqual(configured.CFBundleURLTypes, original.CFBundleURLTypes);
  assert.equal(configured.unrelated, true);
  assert.equal(configured.UIApplicationSceneManifest.UIApplicationSupportsMultipleScenes, false);
  assert.equal(
    configured.UIApplicationSceneManifest.UISceneConfigurations
      .UIWindowSceneSessionRoleApplication[0].UISceneDelegateClassName,
    "$(PRODUCT_MODULE_NAME).AmbleSceneDelegate",
  );
  assert.deepEqual(configureSceneManifest(configured), configured);
  assert.equal(original.UIApplicationSceneManifest, undefined);
});

test("refuses unfamiliar native startup and existing scene ownership", () => {
  assert.throws(
    () => configureSceneAppDelegate(template.replace("UIScreen.main.bounds", "customFrame")),
    /supported Expo Swift startup template/,
  );
  assert.throws(
    () => configureSceneManifest({ UIApplicationSceneManifest: {} }),
    /existing scene configuration/,
  );
});
