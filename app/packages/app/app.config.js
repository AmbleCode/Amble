// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Modified by Amble: isolate the staged application's identity and cloud ownership.
const {
  applyAmbleIdentity,
  carPlayEnabled,
  isValidAmblePlayVersionCode,
} = require("./amble-product.cjs");
const fs = require("node:fs");
const path = require("node:path");
const pkg = require("./package.json");
const withAndroidAsyncStorageSize = require("./plugins/with-android-async-storage-size");
const withAndroidDisableViewPreallocation = require("./plugins/with-android-disable-view-preallocation");
const withAndroidIgnoreBoldText = require("./plugins/with-android-ignore-bold-text");
const withAndroidOptionalCamera = require("./plugins/with-android-optional-camera");
const withAndroidProfileable = require("./plugins/with-android-profileable");
const withAndroidSplashWindowBackground = require("./plugins/with-android-splash-window-background");
const withAndroidTransparentNavigationBar = require("./plugins/with-android-transparent-navigation-bar");
const withFdroidAutolinking = require("./plugins/with-fdroid-autolinking");
const withPasteInput = require("./plugins/with-paste-input");
const withClientPreview = require("./plugins/with-client-preview");
const withLegalAssets = require("./plugins/with-legal-assets");
const withIosPodDeploymentTarget = require("./plugins/with-ios-pod-deployment-target");
const withWatchCompanion = require("./plugins/with-watch-companion");
const withWatchLaunch = require("./plugins/with-watch-launch");
const withWearCompanion = require("./plugins/with-wear-companion");
const withWidgets = require("./plugins/with-widgets");
const withNotificationAvatars = require("./plugins/with-notification-avatars");
const withBackgroundAlerts = require("./plugins/with-background-alerts");
const withAndroidReleaseCompatibility = require("./plugins/with-android-release-compatibility");
const withAndroidScroll = require("./modules/paseo-scroll/app.plugin");
const withGoogleSignIn = require("./plugins/with-google-sign-in");
const { googleSignInConfiguration } = require("./google-sign-in-config.cjs");
const withAndroidDisplayMetrics = require("./modules/paseo-display-metrics/app.plugin");
const withAndroidSavedState = require("./modules/paseo-saved-state/app.plugin");
const { getNativeReleaseVersion } = require("./native-release-version");
const { ageAssuranceConfig } = require("./age-assurance-config.cjs");
const {
  androidVersionCode: playVersionCode,
  version: ambleAppVersion,
} = require("./amble-version.json");
const appVariant = process.env.APP_VARIANT ?? "production";
const isFdroidBuild = process.env.PASEO_FDROID_BUILD === "1";
const isWatchdogBuild = process.env.PASEO_WATCHDOG_BUILD === "1";
const isProfileBuild = process.env.PASEO_PROFILE_BUILD === "1";
const googleSignIn = isFdroidBuild ? null : googleSignInConfiguration(process.env);
const cameraPurpose =
  "Allow $(PRODUCT_NAME) to use your camera for pairing QR codes, photos and videos you take to send, and app previews you explicitly approve.";
const microphonePurpose =
  "Allow $(PRODUCT_NAME) to use your microphone for voice input, videos you record to send, and app previews you explicitly approve.";
// iOS 27 lets Amble answer WebKit's per-preview location request. iOS 18.4 through 26 has no
// public hook; WebKit shows its own per-site prompt there, which Amble cannot replace.
const locationPurpose =
  "Allow $(PRODUCT_NAME) to use your location for app previews you explicitly approve.";

// Expo module functions with Record-typed arguments (for example expo-file-system
// makeDirectoryAsync/getInfoAsync) are decoded with Kotlin reflection and annotations. Keep
// them intact in every R8 mode (docs/implementation/android-r8-expo-records-20261026.md).
const expoRecordKeepRules = [
  "-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,RuntimeVisibleAnnotations,AnnotationDefault",
  "-keep class kotlin.Metadata { *; }",
  "-keep class expo.modules.kotlin.** { *; }",
  "-keepclassmembers class * implements expo.modules.kotlin.records.Record { *; }",
  "-keepclassmembers class * implements expo.modules.kotlin.types.Enumerable { *; }",
].join("\n");

const buildProfile = isFdroidBuild
  ? {
      androidPermissions: [
        "RECORD_AUDIO",
        "android.permission.RECORD_AUDIO",
        "android.permission.MODIFY_AUDIO_SETTINGS",
      ],
      cameraPlugins: [],
      fdroidPlugins: [withFdroidAutolinking],
      notificationPlugins: [],
      purchasePlugins: [],
    }
  : {
      androidPermissions: [
        "RECORD_AUDIO",
        "android.permission.RECORD_AUDIO",
        "android.permission.MODIFY_AUDIO_SETTINGS",
        "CAMERA",
        "android.permission.CAMERA",
      ],
      cameraPlugins: [["expo-camera", { cameraPermission: cameraPurpose }]],
      fdroidPlugins: [],
      purchasePlugins: [["expo-iap", { android: { store: "play" } }]],
      notificationPlugins: [
        [
          "expo-notifications",
          {
            icon: "./assets/images/notification-icon.png",
            color: "#20744A",
            sounds: [
              "./assets/notifications/notification_chime.wav",
              "./assets/notifications/notification_ding.wav",
              "./assets/notifications/notification_bell.wav",
              "./assets/notifications/notification_marimba.wav",
              "./assets/notifications/notification_bubble.wav",
              "./assets/notifications/notification_soft.wav",
            ],
          },
        ],
      ],
    };

function readTrimmedEnv(key) {
  const value = process.env[key];
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function resolveSecretFile(params) {
  const fromEnv = readTrimmedEnv(params.envKey);
  if (fromEnv) {
    return fromEnv;
  }

  const fallbackAbsolutePath = path.resolve(__dirname, params.fallbackRelativePath);
  if (fs.existsSync(fallbackAbsolutePath)) {
    return params.fallbackRelativePath;
  }

  return undefined;
}

const variants = {
  production: {
    name: "Amble",
    iosBundleIdentifier: "net.lyrestudio.lyre",
    androidPackageId: "net.lyrestudio.lyre",
    googleServicesFile: resolveSecretFile({
      envKey: "GOOGLE_SERVICES_FILE_PROD",
      fallbackRelativePath: "./.secrets/google-services.prod.json",
    }),
    googleServiceInfoPlist: resolveSecretFile({
      envKey: "GOOGLE_SERVICE_INFO_PLIST_PROD",
      fallbackRelativePath: "./.secrets/GoogleService-Info.prod.plist",
    }),
  },
  development: {
    name: "Amble Debug",
    iosBundleIdentifier: "net.lyrestudio.lyre.debug",
    androidPackageId: "net.lyrestudio.lyre.debug",
    googleServicesFile: resolveSecretFile({
      envKey: "GOOGLE_SERVICES_FILE_DEBUG",
      fallbackRelativePath: "./.secrets/google-services.debug.json",
    }),
    googleServiceInfoPlist: resolveSecretFile({
      envKey: "GOOGLE_SERVICE_INFO_PLIST_DEBUG",
      fallbackRelativePath: "./.secrets/GoogleService-Info.debug.plist",
    }),
  },
};

const variant = variants[appVariant] ?? variants.production;
const nativeReleaseVersion = getNativeReleaseVersion(pkg.version);
const appleAgeAssurance = ageAssuranceConfig(ambleAppVersion);
// Play uploads need their own increasing counter without changing upstream or iOS versions.
if (!isValidAmblePlayVersionCode(playVersionCode)) {
  throw new Error("Invalid Amble Play version code.");
}

export default applyAmbleIdentity({
  expo: {
    name: variant.name,
    slug: "lyre-foundation",
    version: ambleAppVersion,
    orientation: "default",
    icon: "./assets/images/icon.png",
    scheme: ["amble", "amble-foundation", "lyre", "lyre-foundation"],
    userInterfaceStyle: "automatic",
    newArchEnabled: true,
    ios: {
      icon: "./assets/images/Amble.icon",
      usesAppleSignIn: true,
      supportsTablet: true,
      // Required for the client Wake-on-LAN broadcast; declaring it does not obtain
      // Apple's approval. See docs/agents/wake-on-lan.md.
      entitlements: {
        ...appleAgeAssurance.entitlement,
        // Apple granted CarPlay voice-based conversation for the production App ID
        // (net.lyrestudio.lyre). The matching scene is added by with-call-platform.
        ...(appVariant === "production" && process.env.LYRE_CARPLAY !== "0"
          ? { "com.apple.developer.carplay-voice-based-conversation": true }
          : {}),
        ...(process.env.EXPO_PUBLIC_LYRE_DISABLE_REMOTE_WAKE === "1"
          ? {}
          : { "com.apple.developer.networking.multicast": true }),
      },
      infoPlist: {
        ...appleAgeAssurance.infoPlist,
        NSMicrophoneUsageDescription: microphonePurpose,
        NSLocationWhenInUseUsageDescription: locationPurpose,
        NSBonjourServices: ["_originai._tcp"],
        NSLocalNetworkUsageDescription:
          process.env.EXPO_PUBLIC_LYRE_DISABLE_REMOTE_WAKE === "1"
            ? "Amble uses your local network to connect to your computer."
            : "Amble uses your local network to connect to your computer and, when you allow it, to wake that computer.",
        NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
        // Answers App Store Connect's per-build encryption questions. Amble does
        // encrypt (NaCl, SRP, TLS), using standard algorithms only, and is not
        // offered in France, so Apple asks for no export documentation. Revisit
        // this before adding another kind of encryption or offering it in France.
        ITSAppUsesNonExemptEncryption: false,
      },
      bundleIdentifier: variant.iosBundleIdentifier,
      ...(variant.googleServiceInfoPlist
        ? { googleServicesFile: variant.googleServiceInfoPlist }
        : {}),
      buildNumber: nativeReleaseVersion.iosBuildNumber,
    },
    android: {
      adaptiveIcon: {
        backgroundColor: "#000000",
        foregroundImage: "./assets/images/android-icon-foreground.png",
        backgroundImage: "./assets/images/android-icon-background.png",
        // Android 13+ themed icons use this flat alpha mask.
        monochromeImage: "./assets/images/android-icon-monochrome.png",
      },
      edgeToEdgeEnabled: true,
      predictiveBackGestureEnabled: false,
      softwareKeyboardLayoutMode: "resize",
      // Allow HTTP connections for local network hosts (required for release builds)
      usesCleartextTraffic: true,
      permissions: buildProfile.androidPermissions,
      // Expo may auto-apply the installed camera plugin before F-Droid autolinking excludes it.
      blockedPermissions: isFdroidBuild ? ["android.permission.CAMERA"] : [],
      package: variant.androidPackageId,
      versionCode:
        appVariant === "production" && !isFdroidBuild
          ? playVersionCode
          : nativeReleaseVersion.androidVersionCode,
      ...(variant.googleServicesFile ? { googleServicesFile: variant.googleServicesFile } : {}),
    },
    web: { output: "single", favicon: "./assets/images/favicon.png" },
    autolinking: { searchPaths: ["../../node_modules", "./node_modules"] },
    plugins: [
      "./modules/paseo-hardware-keyboard/app.plugin",
      "expo-apple-authentication",
      [withGoogleSignIn, googleSignIn ?? {}],
      ["expo-image-picker", { photosPermission: false }],
      [
        "expo-local-authentication",
        { faceIDPermission: "Allow $(PRODUCT_NAME) to use Face ID to unlock the app." },
      ],
      withAndroidReleaseCompatibility,
      ["expo-secure-store", { configureAndroidBackup: true }],
      ["expo-router", { asyncRoutes: { web: "production" } }],
      // Listed before paste input: see the note in the plugin.
      ...(process.env.LYRE_WATCH_COMPANION === "1" ||
      carPlayEnabled(process.env, variant.name.endsWith("Debug"))
        ? [[withWatchLaunch, { watch: process.env.LYRE_WATCH_COMPANION === "1" }]]
        : []),
      withPasteInput,
      withIosPodDeploymentTarget,
      ...(process.env.LYRE_WATCH_COMPANION === "1" ? [withWatchCompanion] : []),
      // Incoming text, links, images and files from the system share sheet. The iOS extension
      // needs its own App ID, App Group and App Store profile
      // (app/packages/app/src/features/mobile-viewer/share-in/README.md).
      ...(process.env.LYRE_SHARE_IN === "1"
        ? [
            [
              "expo-share-intent",
              {
                androidIntentFilters: ["*/*"],
                androidMultiIntentFilters: ["image/*", "*/*"],
                iosActivationRules: {
                  NSExtensionActivationSupportsText: true,
                  NSExtensionActivationSupportsWebURLWithMaxCount: 1,
                  NSExtensionActivationSupportsWebPageWithMaxCount: 1,
                  NSExtensionActivationSupportsImageWithMaxCount: 10,
                  NSExtensionActivationSupportsFileWithMaxCount: 10,
                },
              },
            ],
          ]
        : []),
      // Home screen widgets. Android's needs no account setup; the iOS extension and Live
      // Activity are added only with LYRE_WIDGETS=1.
      withWidgets,
      withClientPreview,
      withLegalAssets,
      // The Wear OS app. Opt-in, and never in F-Droid builds (it needs Google Play services).
      ...(process.env.LYRE_WEAR_COMPANION === "1" && !isFdroidBuild ? [withWearCompanion] : []),
      withAndroidScroll,
      withAndroidDisplayMetrics,
      withAndroidSavedState,
      withAndroidDisableViewPreallocation,
      withAndroidIgnoreBoldText,
      [withAndroidAsyncStorageSize, 64],
      ...buildProfile.cameraPlugins,
      withAndroidOptionalCamera,
      [
        "expo-splash-screen",
        {
          image: "./assets/images/splash-icon.png",
          imageWidth: 200,
          resizeMode: "contain",
          backgroundColor: "#000000",
          dark: { backgroundColor: "#000000" },
        },
      ],
      withAndroidSplashWindowBackground,
      withAndroidTransparentNavigationBar,
      ...buildProfile.notificationPlugins,
      // Keeps a push and a background-connection alert from both showing; needs expo-notifications.
      ...(buildProfile.notificationPlugins.length > 0 ? [withBackgroundAlerts] : []),
      // Bot pictures on notifications (iOS extension + Android receiver); needs expo-notifications.
      ...(process.env.LYRE_NOTIFICATION_AVATARS === "1" &&
      buildProfile.notificationPlugins.length > 0
        ? [withNotificationAvatars]
        : []),
      ...buildProfile.purchasePlugins,
      ["expo-audio", { microphonePermission: microphonePurpose }],
      ["expo-gradle-jvmargs", { xmx: "4096m", maxMetaspace: "1024m" }],
      [
        "expo-build-properties",
        {
          ios: {
            // Expo SDK 57 owns the scene lifecycle (Amble's plugins/with-ios-scene-lifecycle.js
            // targeted the SDK 54 template); paste input attaches to Expo's scene delegate.
            enableSceneSupport: true,
            // Required by GoogleSignIn's Swift pods with Expo's static linkage.
            extraPods: [
              { name: "AppCheckCore", modular_headers: true },
              { name: "GoogleUtilities", modular_headers: true },
              { name: "RecaptchaInterop", modular_headers: true },
            ],
          },
          android: {
            minSdkVersion: 29,
            // Compile the reviewed Android compatibility fixes in React Native;
            // its prebuilt AAR does not consume patched Java/Kotlin source.
            buildReactNativeFromSource: appVariant === "production",
            ...(appVariant === "production" ? { extraProguardRules: expoRecordKeepRules } : {}),
            kotlinVersion: "2.1.20",
            enableMinifyInReleaseBuilds: true,
            enableShrinkResourcesInReleaseBuilds: true,
            // Allow HTTP connections for local network hosts in release builds
            usesCleartextTraffic: true,
          },
        },
      ],
      ...buildProfile.fdroidPlugins,
      ...(isProfileBuild || isWatchdogBuild ? [withAndroidProfileable] : []),
    ],
    experiments: { typedRoutes: true, reactCompiler: true, autolinkingModuleResolution: true },
    extra: {
      ambleWatchCompanionEnabled: process.env.LYRE_WATCH_COMPANION === "1",
      ambleWearCompanionEnabled: process.env.LYRE_WEAR_COMPANION === "1" && !isFdroidBuild,
      // iOS widgets and the Live Activity; normal release builds include them.
      ambleWidgetsEnabled: process.env.LYRE_WIDGETS === "1",
      // Live calls are off by default. No background mode, VoIP push or CallKit is enabled.
      ambleWatchLiveCallsEnabled: process.env.LYRE_WATCH_LIVE_CALLS !== "0",
      // One operator flag; absent or malformed values keep reporting dormant on every client.
      // Public builds always expose safety reporting. Receiver/session checks
      // independently authorize delivery; development can exercise the off path.
      ambleSafetyReportsEnabled:
        appVariant === "production" || process.env.LYRE_SAFETY_REPORTS_ENABLED === "true",
      fdroidBuild: isFdroidBuild,
      profileBuild: isProfileBuild,
      watchdogBuild: isWatchdogBuild,
      developmentBuild: appVariant === "development",
      googleSignIn,
      diagnosticRevision: process.env.PASEO_DIAGNOSTIC_REVISION,
      diagnosticBuildTime: process.env.PASEO_DIAGNOSTIC_BUILD_TIME,
      router: {},
    },
  },
});
