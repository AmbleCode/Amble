/**
 * Every "what is still missing" line the Release tools page can show. The app translates
 * these by their exact English text, so a new or reworded line needs its translation in
 * `store-publish-tools-toolkit.ts`; `release-tools-host-copy.test.ts` in the app checks it.
 */
export const RELEASE_TOOL_REQUIREMENTS = {
  projectLane:
    "This project contains a Fastfile or Pluginfile. Move it out of the project before running Amble's curated tools.",
  fastlaneMissing:
    "Fastlane is unavailable on this computer. Return to Publish setup to install it, then check again.",
  macSigning:
    "Signing certificates are installed into the macOS keychain. Connect to a Mac, then check again.",
  playKey: "Connect the Google Play service-account key in Setup, then check again.",
  appStoreKey: "Connect the App Store Connect API key in Setup, then check again.",
  signingRepo: "Save a certificates repository in Code signing, then check again.",
  matchPassword: "Save the match password in Code signing, then check again.",
  identity:
    "This project has no bundle identifier or package name yet. Add it in Setup, then check again.",
  identityNextStep: "Add it in Setup, then check again.",
  identityNeedsNewerClient:
    "Open Release tools in an updated Amble client to check this project's app identity.",
  androidBundle:
    "No signed Android bundle is in this project yet. Build it in Publish, then run this.",
  iosArtifact: "No signed .ipa is in this project yet. Build it in Publish, then run this.",
  framingNeedsCaptures: "Capture screenshots first, then frame the output for the selected store.",
  framingNeedsOutput:
    "Capture screenshots first. Framing reads fastlane/screenshots for iOS or fastlane/metadata/android for Android.",
  iosCaptureNeedsMac: "iOS capture needs a Mac with Xcode. Connect to a Mac, then check again.",
  iosProject:
    "Generate the native iOS project on your Mac first, then add a UI Test target in Xcode.",
  snapfile: "Create and edit the Snapfile in Prepare screenshots, then check again.",
  androidProject:
    "Generate the native Android project first (npx expo prebuild --platform android for an Expo project). This does not upload to a store.",
  screengrabfile:
    "Create and edit the Screengrabfile in Prepare screenshots, then build the debug app and test APKs.",
  imageMagick:
    "Install ImageMagick on this computer, then check again. Fastlane downloads device frames on its first run.",
  xcode: "Install Xcode and select its command-line tools on the Mac, then check again.",
  androidDevice: "Start an Android emulator or connect and authorize a device, then check again.",
  appleSession:
    "Push certificates require an Apple ID session on this computer. App Store Connect API keys cannot authorize pem; sign in with Fastlane on the host first.",
  uiTestNeedsProject:
    "Generate the native iOS project before creating a UI test. Then add it to a shared Xcode UI Test scheme.",
  instrumentationNeedsProject:
    "Generate the native Android project before creating an instrumentation test.",
} as const;
