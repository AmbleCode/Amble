const assert = require("node:assert/strict");
const { test } = require("node:test");
const { configureGoogleAppDelegate } = require("./with-google-sign-in");
const { configureSceneAppDelegate } = require("./with-ios-scene-lifecycle");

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
#if os(iOS) || os(tvOS)
    window = UIWindow(frame: UIScreen.main.bounds)
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)
#endif
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }
  public override func application(
    _ app: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    return super.application(app, open: url, options: options)
      || RCTLinkingManager.application(app, open: url, options: options)
  }
}
`;

test("routes Google callbacks before Expo/React Native while retaining other app links", () => {
  const result = configureGoogleAppDelegate(template);
  assert.ok(
    result.indexOf("GIDSignIn.sharedInstance.handle(url)") <
      result.indexOf("return super.application(app, open:"),
  );
  assert.ok(result.includes("RCTLinkingManager.application(app, open: url, options: options)"));
  assert.equal(result.match(/import GoogleSignIn/g).length, 1);
  assert.equal(configureGoogleAppDelegate(result), result);
});

test("composes with the scene lifecycle so warm and cold links reach the same Google handler", () => {
  const googleFirst = configureSceneAppDelegate(configureGoogleAppDelegate(template));
  const sceneFirst = configureGoogleAppDelegate(configureSceneAppDelegate(template));
  assert.equal(googleFirst, sceneFirst);
  assert.ok(sceneFirst.includes("for context in options.urlContexts { forwardURL(context) }"));
  assert.ok(sceneFirst.includes("for context in URLContexts { forwardURL(context) }"));
  assert.ok(
    sceneFirst.includes(
      "appDelegate?.application(UIApplication.shared, open: context.url, options: options)",
    ),
  );
  assert.equal(sceneFirst.match(/GIDSignIn.sharedInstance.handle\(url\)/g).length, 1);
});

test("fails closed on an unsupported delegate template", () => {
  assert.throws(
    () => configureGoogleAppDelegate("import Expo"),
    /requires the Expo Swift URL handler/,
  );
});
