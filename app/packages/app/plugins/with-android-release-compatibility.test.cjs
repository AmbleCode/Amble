const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { AndroidConfig, withAndroidStyles } = require("@expo/config-plugins");
const { withAndroidSettingsGradle, updateAndroidSettingsGradle } = require(
  // The package now restricts subpath exports; load the same build file by path.
  path.join(
    path.dirname(require.resolve("expo-build-properties/package.json")),
    "build",
    "android.js",
  ),
);
const withFdroidAutolinking = require("./with-fdroid-autolinking");
const plugin = require("./with-android-release-compatibility");

const gradleTemplate = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
            def enableShrinkResources = findProperty('android.enableShrinkResourcesInReleaseBuilds') ?: 'false'
            shrinkResources enableShrinkResources.toBoolean()
            minifyEnabled enableMinifyInReleaseBuilds
            proguardFiles getDefaultProguardFile("proguard-android.txt"), "proguard-rules.pro"
        }
    }
}
`;

test("production generation installs the Amble upload signer instead of the template debug signer, including F-Droid", async () => {
  for (const fdroidBuild of [false, true]) {
    const config = plugin({ android: { package: "net.lyrestudio.lyre" }, extra: { fdroidBuild } });
    const run = (contents) =>
      config.mods.android.appBuildGradle({
        ...config,
        modResults: { language: "groovy", contents },
        modRequest: {},
      });
    const first = await run(gradleTemplate);
    assert.equal(
      first.modResults.contents,
      plugin.configureProductionReleaseOptimization(
        plugin.configureProductionReleaseSigning(gradleTemplate),
      ),
    );
    const contents = first.modResults.contents;
    // The debug build type keeps the debug signer; only release uses the upload key.
    assert.match(
      contents,
      /buildTypes \{\r?\n        debug \{\r?\n            signingConfig signingConfigs\.debug\r?\n        \}/,
    );
    assert.match(contents, /^[ \t]+signingConfig[ \t]+ambleUploadSigning[ \t]*$/m);
    assert.doesNotMatch(
      plugin.configureProductionReleaseSigning(contents).split("release {")[1],
      /signingConfigs\.debug/,
    );
    assert.match(contents, /ambleReleaseSigningReady \? signingConfigs\.ambleUpload : null/);
    assert.match(contents, /signingConfigs\.ambleUpload/);
    assert.match(contents, /storeFile ambleKeystoreFile/);
    assert.ok(contents.includes("ANDROID_KEYSTORE_BASE64"));
    assert.ok(contents.includes("PASEO_ANDROID_UNSIGNED_RELEASE"));
    assert.ok(contents.includes("LYRE_RELEASE_SIGNING_MISSING"));
    // Non-optimizing default rules: the optimize variant broke Expo Record arguments on Android.
    assert.match(
      contents,
      /proguardFiles getDefaultProguardFile\("proguard-android\.txt"\), "proguard-rules\.pro"/,
    );
    assert.ok(contents.includes("shrinkResources enableShrinkResources.toBoolean()"));
    assert.ok(contents.includes("minifyEnabled enableMinifyInReleaseBuilds"));
    assert.doesNotMatch(contents, /proguard-android-optimize\.txt/);
    // Idempotent: a second generation over its own output changes nothing.
    assert.equal((await run(contents)).modResults.contents, contents);
    assert.deepEqual(first.extra, { fdroidBuild });
  }
});

test("release rules use the non-optimizing defaults and preserve debug and app rules", () => {
  const configure = plugin.configureProductionReleaseOptimization;
  const withDebugRules = gradleTemplate.replace(
    "        debug {\n            signingConfig",
    '        debug {\n            proguardFiles "debug-rules.pro"\n            signingConfig',
  );
  // The reviewed template already names proguard-android.txt: nothing changes.
  const contents = configure(withDebugRules);
  assert.equal(contents, withDebugRules);
  assert.doesNotMatch(contents, /proguard-android-optimize\.txt/);
  assert.equal(configure(contents), contents);
  // A previously generated optimizing rule file is switched back, once.
  const optimized = withDebugRules.replace("proguard-android.txt", "proguard-android-optimize.txt");
  assert.equal(configure(optimized), withDebugRules);
  const crlf = withDebugRules.replaceAll("\n", "\r\n");
  assert.equal(configure(crlf), crlf);
  assert.equal(configure(optimized.replaceAll("\n", "\r\n")), crlf);
  const singleQuotes = gradleTemplate.replaceAll('"', "'");
  assert.equal(configure(singleQuotes), singleQuotes);
  assert.equal(
    configure(singleQuotes.replace("proguard-android.txt", "proguard-android-optimize.txt")),
    singleQuotes,
  );
});

test("optimization rejects unexpected and ambiguous rule templates including after signing", async () => {
  for (const contents of [
    gradleTemplate.replace("release {", "production {"),
    gradleTemplate.replace('"proguard-android.txt"', '"custom-defaults.pro"'),
    gradleTemplate.replace('"proguard-rules.pro"', '"unreviewed-rules.pro"'),
    gradleTemplate.replace('"proguard-rules.pro"', '"proguard-rules.pro", "unreviewed-rules.pro"'),
    gradleTemplate.replace(
      "            minifyEnabled",
      '            proguardFiles "other-rules.pro"\n            minifyEnabled',
    ),
    gradleTemplate.replace(
      "            minifyEnabled",
      "            if (true) { minifyEnabled true }\n            minifyEnabled",
    ),
    gradleTemplate + '    release {\n        proguardFiles "other.pro"\n    }\n',
    gradleTemplate.replace("            proguardFiles", "            // proguardFiles"),
  ]) {
    assert.throws(
      () => plugin.configureProductionReleaseOptimization(contents),
      /ANDROID_RELEASE_OPTIMIZATION_TEMPLATE_UNSUPPORTED/,
    );
  }
  const config = plugin({ android: { package: "net.lyrestudio.lyre" } });
  await assert.rejects(
    config.mods.android.appBuildGradle({
      ...config,
      modResults: {
        language: "groovy",
        contents: gradleTemplate.replace('"proguard-android.txt"', '"custom-defaults.pro"'),
      },
      modRequest: {},
    }),
    /ANDROID_RELEASE_OPTIMIZATION_TEMPLATE_UNSUPPORTED/,
  );
});

test("development and unrelated application identities retain their signing configuration", () => {
  for (const packageId of ["net.lyrestudio.lyre.debug", "other.application"]) {
    assert.equal(
      plugin({ android: { package: packageId } }).mods.android.appBuildGradle,
      undefined,
    );
    assert.equal(
      plugin({ android: { package: packageId } }).mods.android.settingsGradle,
      undefined,
    );
  }
});

test("production consumes the pinned source-build substitutions and preserves F-Droid settings", async () => {
  const template = 'rootProject.name = "Amble"\nexpoAutolinking.useExpoModules()\n';
  for (const fdroidBuild of [false, true]) {
    let config = plugin({ android: { package: "net.lyrestudio.lyre" } });
    config = withAndroidSettingsGradle(config, {
      android: { buildReactNativeFromSource: true },
    });
    if (fdroidBuild) config = withFdroidAutolinking(config);
    const run = (contents) =>
      config.mods.android.settingsGradle({
        ...config,
        modResults: { language: "groovy", contents },
        modRequest: {},
      });
    const first = (await run(template)).modResults.contents;
    assert.equal((await run(first)).modResults.contents, first);
    for (const module of ["react-android", "react-native", "hermes-android", "hermes-engine"]) {
      assert.equal(first.split(`substitute(module("com.facebook.react:${module}"))`).length, 2);
    }
    assert.equal(first.includes("fdroid-autolinking"), fdroidBuild);
    assert.ok(first.includes("expoAutolinking.useExpoModules()"));
    const crlf = first.replaceAll("\n", "\r\n");
    assert.equal(plugin.configureProductionReactNativeSource(crlf), crlf);
  }
});

test("source-build guard accepts Expo's own reactNativeGradlePlugin include", () => {
  // Expo 54.0.33's generated settings.gradle ends with this unrelated include.
  const expoTemplate =
    "rootProject.name = 'Amble'\n\nexpoAutolinking.useExpoVersionCatalog()\n\n" +
    "include ':app'\nincludeBuild(expoAutolinking.reactNativeGradlePlugin)\n";
  const contents = updateAndroidSettingsGradle({
    contents: expoTemplate,
    buildFromSource: true,
  });
  assert.equal(plugin.configureProductionReactNativeSource(contents), contents);
});

test("source-build guard rejects missing, partial, unknown and competing substitutions", () => {
  const configure = plugin.configureProductionReactNativeSource;
  const supported = updateAndroidSettingsGradle({ contents: "", buildFromSource: true });
  for (const contents of [
    "expoAutolinking.useExpoModules()\n",
    supported.replace('module("com.facebook.react:hermes-android")', 'module("custom:hermes")'),
    supported.replace('project(":packages:react-native:ReactAndroid")', 'project(":custom")'),
    supported.replace(
      "includeBuild(expoAutolinking.reactNative)",
      "// includeBuild(expoAutolinking.reactNative)",
    ),
    supported + "\nincludeBuild(expoAutolinking.reactNative) {}\n",
    supported +
      '\nsubstitute(module("com.facebook.react:react-android")).using(project(":other"))\n',
  ]) {
    assert.throws(() => configure(contents), /ANDROID_REACT_NATIVE_SOURCE_TEMPLATE_UNSUPPORTED/);
  }
});

test("release signing supports CRLF and rejects unknown or ambiguous signer templates unchanged", async () => {
  const configure = plugin.configureProductionReleaseSigning;
  const crlf = gradleTemplate.replaceAll("\n", "\r\n");
  assert.equal(configure(crlf).replaceAll("\r\n", "\n"), configure(gradleTemplate));
  for (const contents of [
    gradleTemplate.replace("release {", "production {"),
    gradleTemplate.replaceAll("signingConfigs.debug", "signingConfigs.ownedRelease"),
    gradleTemplate.replace(
      "            def enableShrinkResources",
      "            signingConfig signingConfigs.ownedRelease\n            def enableShrinkResources",
    ),
    gradleTemplate.replace(
      "release {",
      "release {\n            if (true) { signingConfig signingConfigs.debug }",
    ),
    gradleTemplate + "    release {\n        signingConfig null\n    }\n",
    gradleTemplate.replaceAll("signingConfig signingConfigs.debug", "signingConfig null // custom"),
  ]) {
    assert.throws(() => configure(contents), /ANDROID_RELEASE_SIGNING_TEMPLATE_UNSUPPORTED/);
  }
  const config = plugin({ android: { package: "net.lyrestudio.lyre" } });
  await assert.rejects(
    config.mods.android.appBuildGradle({
      ...config,
      modResults: { language: "kotlin", contents: gradleTemplate },
      modRequest: {},
    }),
    /ANDROID_RELEASE_SIGNING_TEMPLATE_UNSUPPORTED/,
  );
});

test("qualifies splash behavior after upstream styles, preserving base and repeated generation", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "amble-release-resources-"));
  let config = plugin({});
  config = withAndroidStyles(config, (result) => {
    result.modResults.resources.style = [
      {
        $: { name: "Theme.App.SplashScreen", parent: "Theme.SplashScreen" },
        item: [
          { $: { name: "windowSplashScreenBackground" }, _: "@color/splashscreen_background" },
          { $: { name: "windowSplashScreenAnimatedIcon" }, _: "@drawable/splashscreen_logo" },
          { $: { name: "postSplashScreenTheme" }, _: "@style/AppTheme" },
          { $: { name: "android:windowSplashScreenBehavior" }, _: "icon_preferred" },
        ],
      },
    ];
    return result;
  });
  const run = () =>
    config.mods.android.styles({
      ...config,
      modResults: { resources: {} },
      modRequest: { platformProjectRoot: root },
    });
  const first = await run();
  assert.deepEqual(
    first.modResults.resources.style[0].item.map((item) => item.$.name),
    ["windowSplashScreenBackground", "windowSplashScreenAnimatedIcon", "postSplashScreenTheme"],
  );
  const target = path.join(root, "app/src/main/res/values-v33/styles.xml");
  const bytes = await fs.readFile(target);
  const xml = await AndroidConfig.Resources.readResourcesXMLAsync({ path: target });
  // The qualified resource reproduces the complete former generated XML;
  // it must not depend on an Android tree already being tracked in source.
  assert.deepEqual(xml.resources.style, [
    {
      $: { name: "Theme.App.SplashScreen", parent: "Theme.SplashScreen" },
      item: [
        { $: { name: "windowSplashScreenBackground" }, _: "@color/splashscreen_background" },
        { $: { name: "windowSplashScreenAnimatedIcon" }, _: "@drawable/splashscreen_logo" },
        { $: { name: "postSplashScreenTheme" }, _: "@style/AppTheme" },
        { $: { name: "android:windowSplashScreenBehavior" }, _: "icon_preferred" },
      ],
    },
  ]);
  await run();
  assert.deepEqual(await fs.readFile(target), bytes);
});

test("camera hardware is optional without modifying permissions or other features", async () => {
  const config = plugin({});
  const manifest = {
    $: { package: "existing.identity" },
    application: [{}],
    "uses-permission": [{ $: { "android:name": "android.permission.CAMERA" } }],
    "uses-feature": [
      { $: { "android:name": "android.hardware.microphone", "android:required": "false" } },
    ],
  };
  const before = structuredClone(manifest);
  const run = () =>
    config.mods.android.manifest({ ...config, modResults: { manifest }, modRequest: {} });
  await run();
  await run();
  assert.deepEqual(manifest.$, {
    ...before.$,
    "xmlns:tools": "http://schemas.android.com/tools",
  });
  assert.deepEqual(manifest["uses-permission"], before["uses-permission"]);
  assert.deepEqual(manifest["uses-feature"][0], before["uses-feature"][0]);
  assert.deepEqual(manifest["uses-feature"][1], {
    $: { "android:name": "android.hardware.camera", "android:required": "false" },
  });
  assert.equal(manifest["uses-feature"].length, 2);
});

test("fresh and stale Android main manifests remove overlay and bound legacy storage", async () => {
  const config = plugin({ android: { permissions: ["RECORD_AUDIO"] } });
  const run = async (manifest) => {
    const first = await config.mods.android.manifest({
      ...config,
      modResults: { manifest },
      modRequest: {},
    });
    const once = structuredClone(first.modResults.manifest);
    const second = await config.mods.android.manifest({
      ...config,
      modResults: first.modResults,
      modRequest: {},
    });
    assert.deepEqual(second.modResults.manifest, once);
    return once;
  };
  const fresh = await run({ $: {}, application: [{}] });
  assert.deepEqual(fresh["uses-permission"], []);
  const withDefaults = AndroidConfig.Permissions.withPermissions(plugin({ android: {} }), [
    "android.permission.READ_EXTERNAL_STORAGE",
    "android.permission.SYSTEM_ALERT_WINDOW",
  ]);
  const defaultResult = await withDefaults.mods.android.manifest({
    ...withDefaults,
    modResults: { manifest: { $: {}, application: [{}] } },
    modRequest: {},
  });
  assert.deepEqual(defaultResult.modResults.manifest["uses-permission"], [
    {
      $: {
        "android:name": "android.permission.READ_EXTERNAL_STORAGE",
        "android:maxSdkVersion": "32",
      },
    },
  ]);

  const stale = await run({
    $: {},
    application: [{}],
    "uses-permission": [
      { $: { "android:name": "android.permission.SYSTEM_ALERT_WINDOW" } },
      { $: { "android:name": "android.permission.READ_EXTERNAL_STORAGE" } },
      {
        $: {
          "android:name": "android.permission.READ_EXTERNAL_STORAGE",
          "android:maxSdkVersion": "28",
        },
      },
      {
        $: {
          "android:name": "android.permission.WRITE_EXTERNAL_STORAGE",
          "android:maxSdkVersion": "33",
        },
      },
      { $: { "android:name": "com.android.vending.BILLING" } },
      { $: { "android:name": "android.permission.CAMERA", "custom:flag": "keep" } },
    ],
  });
  assert.deepEqual(
    stale["uses-permission"].map((entry) => entry.$),
    [
      { "android:name": "android.permission.READ_EXTERNAL_STORAGE", "android:maxSdkVersion": "32" },
      { "android:name": "android.permission.READ_EXTERNAL_STORAGE", "android:maxSdkVersion": "28" },
      {
        "android:name": "android.permission.WRITE_EXTERNAL_STORAGE",
        "android:maxSdkVersion": "32",
      },
      { "android:name": "com.android.vending.BILLING" },
      { "android:name": "android.permission.CAMERA", "custom:flag": "keep" },
    ],
  );
  await assert.rejects(
    () =>
      run({
        $: {},
        application: [{}],
        "uses-permission": [
          {
            $: {
              "android:name": "android.permission.READ_EXTERNAL_STORAGE",
              "android:maxSdkVersion": "future",
            },
          },
        ],
      }),
    /ANDROID_LEGACY_STORAGE_BOUND_INVALID/,
  );
});

test("SDK-23 permission entries receive the same overlay and storage policy", async () => {
  const config = plugin({});
  const manifest = {
    $: {},
    application: [{}],
    "uses-permission": [{ $: { "android:name": "android.permission.READ_EXTERNAL_STORAGE" } }],
    "uses-permission-sdk-23": [
      { $: { "android:name": "android.permission.SYSTEM_ALERT_WINDOW" } },
      { $: { "android:name": "android.permission.READ_EXTERNAL_STORAGE" } },
      {
        $: {
          "android:name": "android.permission.WRITE_EXTERNAL_STORAGE",
          "android:maxSdkVersion": "28",
        },
      },
      { $: { "android:name": "com.android.vending.BILLING", "custom:flag": "keep" } },
    ],
  };
  const run = () =>
    config.mods.android.manifest({ ...config, modResults: { manifest }, modRequest: {} });
  await run();
  const once = structuredClone(manifest);
  await run();
  assert.deepEqual(manifest, once);
  assert.deepEqual(manifest["uses-permission-sdk-23"], [
    {
      $: {
        "android:name": "android.permission.READ_EXTERNAL_STORAGE",
        "android:maxSdkVersion": "32",
      },
    },
    {
      $: {
        "android:name": "android.permission.WRITE_EXTERNAL_STORAGE",
        "android:maxSdkVersion": "28",
      },
    },
    { $: { "android:name": "com.android.vending.BILLING", "custom:flag": "keep" } },
  ]);
  assert.equal(manifest["uses-permission"][0].$["android:maxSdkVersion"], "32");
});

test("large-screen scanner activity is not restricted to portrait", async () => {
  const config = plugin({});
  const manifest = {
    $: {},
    application: [
      {
        activity: [
          {
            $: {
              "android:name":
                "com.google.mlkit.vision.codescanner.internal.GmsBarcodeScanningDelegateActivity",
              "android:screenOrientation": "portrait",
              "android:exported": "false",
            },
          },
          {
            $: { "android:name": ".MainActivity", "android:screenOrientation": "unspecified" },
          },
        ],
      },
    ],
    "uses-feature": [],
  };
  const run = () =>
    config.mods.android.manifest({ ...config, modResults: { manifest }, modRequest: {} });

  await run();
  await run();

  assert.deepEqual(manifest.application[0].activity[0].$, {
    "android:name":
      "com.google.mlkit.vision.codescanner.internal.GmsBarcodeScanningDelegateActivity",
    "tools:remove": "android:screenOrientation",
    "android:exported": "false",
  });
  assert.equal(manifest.$["xmlns:tools"], "http://schemas.android.com/tools");
  assert.equal(manifest.application[0].activity[1].$["android:screenOrientation"], "unspecified");
});

test("a Gradle file with Windows line endings is accepted and gets the Amble upload signer", () => {
  const crlf = gradleTemplate.replace(/\n/g, "\r\n");
  const output = plugin.configureProductionReleaseSigning(crlf);
  assert.match(output, /signingConfig ambleUploadSigning/);
  assert.doesNotMatch(output, /signingConfig signingConfigs\.debug\s*\n\s*def enableShrink/);
});

test("the SDK 57 template, which assigns signingConfig with =, is accepted and keeps that syntax", () => {
  const assigned = gradleTemplate.replace(
    "signingConfig signingConfigs.debug\n            def",
    "signingConfig = signingConfigs.debug\n            def",
  );
  const output = plugin.configureProductionReleaseSigning(assigned);
  assert.match(output, /signingConfig = ambleUploadSigning/);
});
