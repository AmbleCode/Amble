const {
  withAndroidStyles,
  withAndroidManifest,
  withAppBuildGradle,
  withSettingsGradle,
  AndroidConfig,
  XML,
} = require("@expo/config-plugins");
const fs = require("node:fs/promises");
const path = require("node:path");

const signingMarker =
  "// Modified by Amble: release builds are signed with the Google Play upload key.";

// Injected verbatim into the generated android/app/build.gradle. Keep in sync with the
// checked-in engineering tree; any change here must re-verify the produced signer.
const signingResolution = `${signingMarker}
// Inputs come from a gitignored android/keystore.properties (local builds) or the CI
// ANDROID_KEYSTORE_* environment inputs. There is no debug-keystore fallback: a
// release build without an upload signer fails instead of shipping unsigned output.
def ambleSigningProperties = new Properties()
def ambleSigningPropertiesFile = rootProject.file("keystore.properties")
if (ambleSigningPropertiesFile.exists()) {
    ambleSigningPropertiesFile.withReader("UTF-8") { ambleSigningProperties.load(it) }
}
def ambleSigningInput = { String propertyName, String environmentName ->
    def value = ambleSigningProperties.getProperty(propertyName)
    return value != null ? value : System.getenv(environmentName)
}
def ambleKeyAlias = ambleSigningInput("keyAlias", "ANDROID_KEY_ALIAS")
def ambleStorePassword = ambleSigningInput("storePassword", "ANDROID_KEYSTORE_PASSWORD")
def ambleKeyPassword = ambleSigningInput("keyPassword", "ANDROID_KEY_PASSWORD")
def ambleKeystorePath = ambleSigningInput("storeFile", "ANDROID_KEYSTORE_FILE")
def ambleKeystoreFile = null
if (ambleKeystorePath != null && !ambleKeystorePath.trim().isEmpty()) {
    ambleKeystoreFile = file(ambleKeystorePath.trim())
} else if (System.getenv("ANDROID_KEYSTORE_BASE64") != null) {
    ambleKeystoreFile = new File(rootProject.layout.buildDirectory.get().asFile, "amble-signing/upload-keystore.p12")
    ambleKeystoreFile.parentFile.mkdirs()
    ambleKeystoreFile.bytes = Base64.decoder.decode(System.getenv("ANDROID_KEYSTORE_BASE64").trim())
}
def ambleReleaseSigningReady = ambleKeystoreFile != null && ambleKeystoreFile.exists() &&
    ambleKeyAlias != null && ambleStorePassword != null && ambleKeyPassword != null
// CI builds an unsigned artifact in a job without signing secrets, then the separate
// signing job signs it with apksigner. That path opts in here explicitly.
def ambleAllowUnsignedRelease = (System.getenv("AMBLE_ANDROID_UNSIGNED_RELEASE") ?: findProperty("ambleUnsignedRelease") ?: "false").toString().toBoolean()
def ambleRequireReleaseSigning = {
    if (!ambleReleaseSigningReady && !ambleAllowUnsignedRelease) {
        throw new GradleException("AMBLE_RELEASE_SIGNING_MISSING: provide android/keystore.properties or ANDROID_KEYSTORE_* inputs; release builds must not be unsigned or debug-signed.")
    }
}`;

const signingGuard = `// Modified by Amble: fail before packaging when a release build has no upload signer.
gradle.taskGraph.whenReady { taskGraph ->
    def amblePackaging = taskGraph.allTasks.any { task ->
        task.name == "assembleRelease" || task.name == "bundleRelease" ||
            task.name == "packageRelease" || task.name == "packageReleaseBundle" ||
            task.name == "packageReleaseUniversalApk"
    }
    if (amblePackaging) {
        ambleRequireReleaseSigning()
    }
}`;

function unsupported() {
  return new Error(
    "ANDROID_RELEASE_SIGNING_TEMPLATE_UNSUPPORTED: review the generated release block and intended signer",
  );
}

function configureProductionReleaseSigning(source) {
  // Expo writes CRLF on Windows; the patterns below match line ends with `$`, so work on LF text.
  const contents = source.replace(/\r\n/g, "\n");
  // Support only the generated Expo Groovy release block. A changed template or an
  // unknown signer must be reviewed, never silently overwritten with another signer.
  const blocks = [
    ...contents.matchAll(/^([ \t]+)release[ \t]*\{[ \t]*\r?\n([\s\S]*?)^\1\}[ \t]*$/gm),
  ];
  const block = blocks[0];
  const signing = block?.[2].match(
    /^([ \t]+)signingConfig[ \t]*=?[ \t]*(signingConfigs\.debug|null|ambleUploadSigning)[ \t]*$/m,
  );
  if (
    blocks.length !== 1 ||
    !signing ||
    /[{}]/.test(block[2]) ||
    (block[2].match(/\bsigningConfig\b/g) ?? []).length !== 1
  ) {
    throw unsupported();
  }
  // The Amble upload signer and its marker are injected together or not at all.
  if ((signing[2] === "ambleUploadSigning") !== contents.includes(signingMarker)) {
    throw unsupported();
  }
  if (signing[2] === "ambleUploadSigning") return contents;

  const configs = contents.match(
    /^([ \t]+)signingConfigs[ \t]*\{[ \t]*\r?\n([\s\S]*?)^\1\}[ \t]*$/m,
  );
  const buildTypes = contents.match(/^([ \t]+)buildTypes[ \t]*\{[ \t]*$/m);
  const androidBlock = contents.match(/^android[ \t]*\{[ \t]*$/m);
  if (!configs || !buildTypes || !androidBlock || contents.includes(signingMarker)) {
    throw unsupported();
  }

  const indent = buildTypes[1];
  const inner = indent + "    ";
  const owned = [
    `${inner}ambleUpload {`,
    `${inner}    if (ambleReleaseSigningReady) {`,
    `${inner}        storeFile ambleKeystoreFile`,
    `${inner}        storePassword ambleStorePassword`,
    `${inner}        keyAlias ambleKeyAlias`,
    `${inner}        keyPassword ambleKeyPassword`,
    `${inner}    }`,
    `${inner}}`,
    "",
  ].join("\n");
  const resolvedDefinition =
    `${indent}def ambleUploadSigning = ambleReleaseSigningReady ? ` +
    `signingConfigs.ambleUpload : null\n`;

  // Splice from the end of the file backwards so earlier indices stay valid.
  let output = contents.replace(/\n*$/, "\n") + signingGuard + "\n";
  const signingLineAt = block.index + block[0].indexOf(signing[0]);
  output =
    output.slice(0, signingLineAt) +
    signing[0].replace(signing[2], "ambleUploadSigning") +
    output.slice(signingLineAt + signing[0].length);
  output = output.slice(0, buildTypes.index) + resolvedDefinition + output.slice(buildTypes.index);
  const configsCloseAt = configs.index + configs[0].lastIndexOf(`${indent}}`);
  output = output.slice(0, configsCloseAt) + owned + output.slice(configsCloseAt);
  output =
    output.slice(0, androidBlock.index) +
    signingResolution +
    "\n\n" +
    output.slice(androidBlock.index);
  return output;
}

function configureProductionReleaseOptimization(contents) {
  // Match only the reviewed Expo release rule list. Preserve app and consumer
  // rules; a changed template must be reviewed before changing the rule file.
  // Release builds keep R8 shrinking and obfuscation but use the NON-optimizing default rules
  // (`proguard-android.txt`). The aggressive `proguard-android-optimize.txt` made every Expo
  // module function with a Record argument fail at runtime on Android
  // (docs/implementation/android-r8-expo-records-20261026.md).
  const blocks = [
    ...contents.matchAll(/^([ \t]+)release[ \t]*\{[ \t]*\r?\n([\s\S]*?)^\1\}[ \t]*$/gm),
  ];
  const block = blocks[0];
  const rules = block?.[2].match(
    /^[ \t]+proguardFiles[ \t]+getDefaultProguardFile\((['"])proguard-android(?:-optimize)?\.txt\1\),[ \t]*(['"])proguard-rules\.pro\2[ \t]*$/m,
  );
  if (
    blocks.length !== 1 ||
    !rules ||
    /[{}]/.test(block[2]) ||
    (block[2].match(/\bproguardFiles\b/g) ?? []).length !== 1 ||
    (block[2].match(/\bgetDefaultProguardFile\b/g) ?? []).length !== 1
  ) {
    throw new Error(
      "ANDROID_RELEASE_OPTIMIZATION_TEMPLATE_UNSUPPORTED: review the generated release rules before enabling optimization",
    );
  }
  const at = block.index + block[0].indexOf(rules[0]);
  return (
    contents.slice(0, at) +
    rules[0].replace("proguard-android-optimize.txt", "proguard-android.txt") +
    contents.slice(at + rules[0].length)
  );
}

// Exact source substitution emitted by expo-build-properties 1.0.10. This also
// builds Hermes from source; do not silently fall back to prebuilt native code.
const reactNativeSourceBuild = `includeBuild(expoAutolinking.reactNative) {
  dependencySubstitution {
    substitute(module("com.facebook.react:react-android")).using(project(":packages:react-native:ReactAndroid"))
    substitute(module("com.facebook.react:react-native")).using(project(":packages:react-native:ReactAndroid"))
    substitute(module("com.facebook.react:hermes-android")).using(project(":packages:react-native:ReactAndroid:hermes-engine"))
    substitute(module("com.facebook.react:hermes-engine")).using(project(":packages:react-native:ReactAndroid:hermes-engine"))
  }
}`;

function configureProductionReactNativeSource(contents) {
  const newline = contents.includes("\r\n") ? "\r\n" : "\n";
  const normalized = contents.replaceAll("\r\n", "\n");
  const escaped = reactNativeSourceBuild.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escaped}$`, "gm");
  const blocks = [...normalized.matchAll(pattern)];
  const rest = normalized.replace(pattern, "");
  if (
    blocks.length < 1 ||
    /includeBuild\s*\(\s*expoAutolinking\.reactNative\b/.test(rest) ||
    /substitute\s*\(\s*module\s*\(\s*["']com\.facebook\.react:(?:react-android|react-native|hermes-android|hermes-engine)["']/.test(
      rest,
    )
  ) {
    throw new Error(
      "ANDROID_REACT_NATIVE_SOURCE_TEMPLATE_UNSUPPORTED: review the production React Native and Hermes source substitutions",
    );
  }
  // Upstream appends this block on non-clean prebuilds. Retain one reviewed
  // substitution owner, preserving the rest of settings (including F-Droid).
  if (blocks.length === 1) return contents;
  const firstEnd = blocks[0].index + reactNativeSourceBuild.length;
  return (
    normalized.slice(0, firstEnd) +
    normalized.slice(firstEnd).replace(new RegExp(`\n${escaped}\n?`, "g"), "")
  ).replaceAll("\n", newline);
}

// Register before other style plugins so this mod runs after their resource edits.
module.exports = function withAndroidReleaseCompatibility(config) {
  if (config.android?.package === "net.lyrestudio.lyre") {
    // Registered before expo-build-properties so this guard sees its final edits.
    config = withSettingsGradle(config, (result) => {
      if (result.modResults.language !== "groovy") {
        throw new Error(
          "ANDROID_REACT_NATIVE_SOURCE_TEMPLATE_UNSUPPORTED: expected Expo Groovy output",
        );
      }
      result.modResults.contents = configureProductionReactNativeSource(result.modResults.contents);
      return result;
    });
    config = withAppBuildGradle(config, (result) => {
      if (result.modResults.language !== "groovy") {
        throw new Error(
          "ANDROID_RELEASE_SIGNING_TEMPLATE_UNSUPPORTED: expected Expo Groovy output",
        );
      }
      // Expo's template uses its public debug key. Production output is signed with the
      // owner's Google Play upload key when configured, and otherwise stays unsigned.
      result.modResults.contents = configureProductionReleaseOptimization(
        configureProductionReleaseSigning(result.modResults.contents),
      );
      return result;
    });
  }
  config = withAndroidManifest(config, (result) => {
    const manifest = result.modResults.manifest;
    const legacyStorage = new Set([
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
    ]);
    for (const tag of ["uses-permission", "uses-permission-sdk-23"]) {
      if (tag !== "uses-permission" && !manifest[tag]) continue;
      manifest[tag] = (manifest[tag] ?? []).filter((permission) => {
        const name = permission.$?.["android:name"];
        if (name === "android.permission.SYSTEM_ALERT_WINDOW") return false;
        if (legacyStorage.has(name)) {
          const bound = permission.$["android:maxSdkVersion"];
          if (bound !== undefined && !/^\d+$/.test(bound)) {
            throw new Error("ANDROID_LEGACY_STORAGE_BOUND_INVALID");
          }
          if (bound === undefined || Number(bound) > 32) {
            permission.$["android:maxSdkVersion"] = "32";
          }
        }
        return true;
      });
    }
    const scannerActivityName =
      "com.google.mlkit.vision.codescanner.internal.GmsBarcodeScanningDelegateActivity";
    const application = manifest.application?.[0];
    if (!application) throw new Error("ANDROID_MANIFEST_APPLICATION_MISSING");
    manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    const activities = (application.activity ??= []);
    let scannerActivity = activities.find(
      (activity) => activity.$?.["android:name"] === scannerActivityName,
    );
    if (!scannerActivity) {
      scannerActivity = { $: { "android:name": scannerActivityName } };
      activities.push(scannerActivity);
    }
    scannerActivity.$["tools:remove"] = "android:screenOrientation";
    delete scannerActivity.$["android:screenOrientation"];
    const features = (manifest["uses-feature"] ??= []);
    const camera = features.find(
      (feature) => feature.$?.["android:name"] === "android.hardware.camera",
    );
    if (camera) camera.$["android:required"] = "false";
    else
      features.push({
        $: { "android:name": "android.hardware.camera", "android:required": "false" },
      });
    return result;
  });
  return withAndroidStyles(config, async (result) => {
    const splash = result.modResults.resources.style?.find(
      (style) => style.$.name === "Theme.App.SplashScreen",
    );
    const attribute = "android:windowSplashScreenBehavior";
    if (!splash?.item?.some((item) => item.$.name === attribute)) return result;
    const qualified = structuredClone(splash);
    splash.item = splash.item.filter((item) => item.$.name !== attribute);
    const target = path.join(
      result.modRequest.platformProjectRoot,
      "app/src/main/res/values-v33/styles.xml",
    );
    const xml = await AndroidConfig.Resources.readResourcesXMLAsync({ path: target });
    const styles = (xml.resources.style ??= []);
    const existing = styles.find((style) => style.$.name === splash.$.name);
    if (existing) {
      // Keep explicit qualified overrides while refreshing inherited base items.
      const overrides = new Map((existing.item ?? []).map((item) => [item.$.name, item]));
      existing.item = qualified.item.map((item) => overrides.get(item.$.name) ?? item);
      for (const item of overrides.values()) {
        if (!existing.item.some((entry) => entry.$.name === item.$.name)) existing.item.push(item);
      }
    } else styles.push(qualified);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await XML.writeXMLAsync({ path: target, xml });
    return result;
  });
};
module.exports.configureProductionReleaseSigning = configureProductionReleaseSigning;
module.exports.configureProductionReleaseOptimization = configureProductionReleaseOptimization;
module.exports.configureProductionReactNativeSource = configureProductionReactNativeSource;
