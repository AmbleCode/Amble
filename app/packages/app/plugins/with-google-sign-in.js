const { IOSConfig, withAppDelegate, withInfoPlist } = require("expo/config-plugins");

const googleUrlHandler = "    if GIDSignIn.sharedInstance.handle(url) { return true }";

function configureGoogleAppDelegate(contents) {
  if (contents.includes(googleUrlHandler)) return contents;
  const openUrl =
    /(public override func application\(\s*_ \w+: UIApplication,\s*open url: URL,[\s\S]*?\) -> Bool \{\n)/;
  if (!openUrl.test(contents))
    throw new Error("Google sign-in requires the Expo Swift URL handler");
  const withImport = contents.includes("import GoogleSignIn\n")
    ? contents
    : `import GoogleSignIn\n${contents}`;
  return withImport.replace(openUrl, `$1${googleUrlHandler}\n`);
}

// Android uses the explicit Web client ID and Credential Manager; no Firebase
// project or Google Services Gradle plugin is needed for account sign-in.
module.exports = function withGoogleSignIn(config, { iosClientId } = {}) {
  if (!iosClientId) return config;
  if (!/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(iosClientId))
    throw new Error("ACCOUNT_OAUTH_SETUP_FAILED");
  const scheme = iosClientId.split(".").toReversed().join(".");
  config = withInfoPlist(config, (mod) => {
    if (!IOSConfig.Scheme.hasScheme(scheme, mod.modResults))
      mod.modResults = IOSConfig.Scheme.appendScheme(scheme, mod.modResults);
    return mod;
  });
  return withAppDelegate(config, (mod) => {
    if (mod.modResults.language !== "swift")
      throw new Error("Google sign-in requires a Swift AppDelegate");
    // AmbleSceneDelegate already forwards warm and cold links to this owner.
    mod.modResults.contents = configureGoogleAppDelegate(mod.modResults.contents);
    return mod;
  });
};
module.exports.configureGoogleAppDelegate = configureGoogleAppDelegate;
