import path from "node:path";
import { describe, expect, test, vi } from "vitest";
import {
  androidSelectionRefusal,
  inspectAndroidSelections,
  type AndroidSelectionFilesystem,
} from "./android-selection.js";

function fixture(files: Record<string, string>, root = path.resolve("/fixtures/project")) {
  const normalized = new Map(
    Object.entries(files).map(([name, value]) => [path.join(root, name), value]),
  );
  const filesystem: AndroidSelectionFilesystem = {
    realpath: vi.fn(async (value: string) => {
      const candidate = path.resolve(value);
      if (
        candidate === root ||
        normalized.has(candidate) ||
        [...normalized.keys()].some((key) => key.startsWith(`${candidate}${path.sep}`))
      )
        return candidate;
      return null;
    }),
    readFile: vi.fn(async (value: string) => {
      const contents = normalized.get(path.resolve(value));
      if (contents === undefined) throw new Error("missing");
      return contents;
    }),
  };
  return { root, filesystem };
}

const settings = `pluginManagement { repositories { google(); mavenCentral() } }\ninclude(":app")`;
const build = `plugins { id("com.android.application") version "8.8.0" }\nandroid { defaultConfig { applicationId = "com.example.demo" } }`;

describe("inspectAndroidSelections", () => {
  test("selects an Expo autolinked app as a bundled release without evaluating Gradle", async () => {
    const { root, filesystem } = fixture({
      "android/settings.gradle": `pluginManagement { includeBuild(reactNativeGradlePlugin) }\nplugins { id("expo-autolinking-settings") }\ninclude ':app'\nincludeBuild(expoAutolinking.reactNativeGradlePlugin)`,
      "android/app/build.gradle": `apply plugin: "com.android.application"\napply plugin: "com.facebook.react"\nreact { bundleCommand = "export:embed" }\nandroid { defaultConfig { applicationId "com.example.expo" } buildTypes { release { if (minify) { minifyEnabled true } } } }`,
    });
    const input = { projectDirectory: root, filesystem };
    expect((await inspectAndroidSelections(input)).selections).toEqual([]);
    expect(await inspectAndroidSelections({ ...input, expo: true })).toEqual({
      diagnostics: [],
      selections: [
        {
          projectPath: "android",
          modulePath: path.join("android", "app"),
          variantName: "release",
          applicationId: "com.example.expo",
          bundleJavaScript: true,
        },
      ],
    });
  });
  test("Expo support keeps module remapping and computed includes denied", async () => {
    for (const settingsText of [
      `plugins { id("expo-autolinking-settings") }\ninclude ':app'\nproject(':app').projectDir = file('../../outside')`,
      `plugins { id("expo-autolinking-settings") }\ninclude projectModules`,
      `plugins { id("expo-autolinking-settings") }\nif (enabled) { include ':app' }`,
    ]) {
      const { root, filesystem } = fixture({
        "android/settings.gradle": settingsText,
        "android/app/build.gradle": build,
      });
      expect(
        (await inspectAndroidSelections({ projectDirectory: root, filesystem, expo: true }))
          .selections,
      ).toEqual([]);
    }
  });
  test("discovers an ordinary Kotlin DSL root project", async () => {
    const { root, filesystem } = fixture({
      "settings.gradle.kts": settings,
      "app/build.gradle.kts": build,
    });
    await expect(
      inspectAndroidSelections({ projectDirectory: root, filesystem }),
    ).resolves.toMatchObject({
      selections: [
        {
          projectPath: ".",
          modulePath: "app",
          variantName: "debug",
          applicationId: "com.example.demo",
        },
      ],
      diagnostics: [],
    });
  });

  test("discovers a Groovy project inside android/", async () => {
    const root = path.resolve("/fixtures/monorepo");
    const { filesystem } = fixture(
      {
        "android/settings.gradle": `include ':app'`,
        "android/app/build.gradle": `apply plugin: 'com.android.application'\nandroid { defaultConfig { applicationId 'com.example.app' } }`,
      },
      root,
    );
    await expect(
      inspectAndroidSelections({ projectDirectory: root, filesystem }),
    ).resolves.toMatchObject({
      selections: [
        {
          projectPath: "android",
          variantName: "debug",
          applicationId: "com.example.app",
        },
      ],
    });
  });

  test("ignores commented includes and reports dynamic plugin configuration", async () => {
    const { root, filesystem } = fixture({
      "settings.gradle": `// include ':evil'\n/* include ':alsoEvil' */\ninclude ':app'`,
      "app/build.gradle": `plugins { alias(libs.plugins.android.application) }`,
    });
    const result = await inspectAndroidSelections({ projectDirectory: root, filesystem });
    expect(result.selections).toHaveLength(0);
    expect(result.diagnostics).toContainEqual({
      code: "ANDROID_SELECTION_NOT_APPLICATION",
    });
  });

  test("discovers literal debug flavor variants and application IDs", async () => {
    const { root, filesystem } = fixture({
      "settings.gradle": settings,
      "app/build.gradle": `${build}\nandroid { productFlavors { free { applicationId 'com.example.free' } paid { } } }`,
    });
    const result = await inspectAndroidSelections({ projectDirectory: root, filesystem });
    expect(result.diagnostics).toEqual([]);
    expect(result.selections).toEqual([
      expect.objectContaining({ variantName: "freeDebug", applicationId: "com.example.free" }),
      expect.objectContaining({ variantName: "paidDebug", applicationId: "com.example.demo" }),
    ]);
  });

  test("rejects dynamic flavor application IDs", async () => {
    const { root, filesystem } = fixture({
      "settings.gradle": settings,
      "app/build.gradle": `${build}\nandroid { productFlavors { free { applicationId = baseId + ".free" } } }`,
    });
    const result = await inspectAndroidSelections({ projectDirectory: root, filesystem });
    expect(result.selections).toEqual([]);
    expect(result.diagnostics).toContainEqual({ code: "ANDROID_SELECTION_DYNAMIC_CONFIGURATION" });
  });

  test("rejects multiple flavor dimensions instead of inventing variants", async () => {
    const { root, filesystem } = fixture({
      "settings.gradle": settings,
      "app/build.gradle": `${build}\nandroid { productFlavors { free { dimension 'tier' } demo { dimension 'channel' } } }`,
    });
    const result = await inspectAndroidSelections({ projectDirectory: root, filesystem });
    expect(result.selections).toEqual([]);
    expect(result.diagnostics).toContainEqual({ code: "ANDROID_SELECTION_DYNAMIC_CONFIGURATION" });
  });

  test("rejects included path traversal and linked modules outside the project", async () => {
    const root = path.resolve("/fixtures/secure");
    const { filesystem } = fixture({ "settings.gradle": `include ':../outside'` }, root);
    const result = await inspectAndroidSelections({ projectDirectory: root, filesystem });
    expect(result.selections).toHaveLength(0);
    expect(result.diagnostics.some(({ code }) => code === "ANDROID_SELECTION_PATH_ESCAPE")).toBe(
      true,
    );
  });

  test("does not claim readiness for missing or unreadable settings", async () => {
    const { root, filesystem } = fixture({});
    const result = await inspectAndroidSelections({ projectDirectory: root, filesystem });
    expect(result.selections).toEqual([]);
    expect(result.diagnostics).toContainEqual({ code: "ANDROID_SELECTION_NO_SETTINGS" });
  });

  test("rejects quoted lookalikes, oversized includes, projectDir, and concatenated IDs", async () => {
    const many = Array.from({ length: 33 }, (_, index) => `':m${index}'`).join(",");
    const { root, filesystem } = fixture({
      "settings.gradle": `include(${many})`,
      "app/build.gradle": `def x = "id('com.android.application')"\nprojectDir = file('../../outside')\nplugins { id("com.android.application") }\nandroid { defaultConfig { applicationId = "com.example." + name } }`,
    });
    const result = await inspectAndroidSelections({ projectDirectory: root, filesystem });
    expect(result.selections).toEqual([]);
    expect(
      result.diagnostics.some(({ code }) => code === "ANDROID_SELECTION_UNSUPPORTED_SETTINGS"),
    ).toBe(true);
  });

  test("rejects a module whose real path escapes the selected project", async () => {
    const { root, filesystem } = fixture({
      "settings.gradle": settings,
      "app/build.gradle": build,
    });
    filesystem.realpath = vi.fn(async (value: string) =>
      value.endsWith(`${path.sep}app`) ? path.resolve("/outside/app") : value,
    );
    const result = await inspectAndroidSelections({ projectDirectory: root, filesystem });
    expect(result.selections).toEqual([]);
    expect(result.diagnostics).toContainEqual({ code: "ANDROID_SELECTION_PATH_ESCAPE" });
  });

  const catalog = [
    "[versions]",
    'agp = "8.8.0"',
    "[plugins]",
    'android-application = { id = "com.android.application", version.ref = "agp" }',
    'kotlin-android = { id = "org.jetbrains.kotlin.android", version = "2.0.0" }',
    'legacy-short = "com.example.legacy:1.0"',
  ].join("\n");

  test("resolves a version catalog plugin alias to the Android application plugin", async () => {
    const { root, filesystem } = fixture({
      "settings.gradle.kts": settings,
      "gradle/libs.versions.toml": catalog,
      "app/build.gradle.kts": `plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}
android { defaultConfig { applicationId = "com.example.cat" } }`,
    });
    expect(await inspectAndroidSelections({ projectDirectory: root, filesystem })).toEqual({
      diagnostics: [],
      selections: [
        {
          projectPath: ".",
          modulePath: "app",
          variantName: "debug",
          applicationId: "com.example.cat",
        },
      ],
    });
  });

  test("does not treat an alias applied with apply false, or a non-application alias, as the app", async () => {
    const { root, filesystem } = fixture({
      "settings.gradle.kts": settings,
      "gradle/libs.versions.toml": catalog,
      "app/build.gradle.kts": `plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android)
}`,
    });
    const result = await inspectAndroidSelections({ projectDirectory: root, filesystem });
    expect(result.selections).toEqual([]);
    expect(result.diagnostics).toEqual([{ code: "ANDROID_SELECTION_NOT_APPLICATION" }]);
  });

  test("keeps an alias the catalog cannot resolve, or another catalog name, unsupported", async () => {
    for (const plugin of [
      "alias(libs.plugins.missing.entry)",
      "alias(other.plugins.android.application)",
    ]) {
      const { root, filesystem } = fixture({
        "settings.gradle.kts": settings,
        "gradle/libs.versions.toml": catalog,
        "app/build.gradle.kts": `plugins { ${plugin} }`,
      });
      const result = await inspectAndroidSelections({ projectDirectory: root, filesystem });
      expect(result.selections).toEqual([]);
      expect(result.diagnostics).toEqual([{ code: "ANDROID_SELECTION_NOT_APPLICATION" }]);
    }
  });

  test("a computed alias elsewhere in the build file still makes the configuration dynamic", async () => {
    const { root, filesystem } = fixture({
      "settings.gradle.kts": settings,
      "gradle/libs.versions.toml": catalog,
      "app/build.gradle.kts": `plugins { alias(libs.plugins.android.application) }
android { defaultConfig { applicationId = "com.example.cat" } }
val x = alias(computed())`,
    });
    const result = await inspectAndroidSelections({ projectDirectory: root, filesystem });
    expect(result.selections).toEqual([]);
    expect(result.diagnostics).toEqual([{ code: "ANDROID_SELECTION_DYNAMIC_CONFIGURATION" }]);
  });

  test("words every refusal for the person instead of one generic message", () => {
    expect(androidSelectionRefusal([{ code: "ANDROID_SELECTION_UNSUPPORTED_SETTINGS" }])).toContain(
      "includeBuild",
    );
    expect(androidSelectionRefusal([{ code: "ANDROID_SELECTION_NOT_APPLICATION" }])).toContain(
      "gradle/libs.versions.toml",
    );
    expect(
      androidSelectionRefusal([{ code: "ANDROID_SELECTION_DYNAMIC_CONFIGURATION" }]),
    ).toContain("conditions, loops or computed application ids");
    expect(androidSelectionRefusal([])).toBe(
      "Amble found no Android application module it can select safely.",
    );
    expect(
      androidSelectionRefusal([
        { code: "ANDROID_SELECTION_NOT_APPLICATION" },
        { code: "ANDROID_SELECTION_NOT_APPLICATION" },
      ]).split("Custom convention plugins").length,
    ).toBe(2);
  });

  test("ignores conditions inside signingConfigs but not elsewhere in the module", async () => {
    const signing = [
      "signingConfigs {",
      '    create("release") {',
      '        storePassword = if (exists) "android" else System.getenv("store_password")',
      "    }",
      "}",
    ].join("\n");
    const header = [
      'plugins { id("com.android.application") }',
      'android { defaultConfig { applicationId = "com.example.signed" }',
    ].join("\n");
    const { root, filesystem } = fixture({
      "settings.gradle.kts": settings,
      "app/build.gradle.kts": `${header}\n${signing}\n}`,
    });
    expect(
      (await inspectAndroidSelections({ projectDirectory: root, filesystem })).selections,
    ).toEqual([
      {
        projectPath: ".",
        modulePath: "app",
        variantName: "debug",
        applicationId: "com.example.signed",
      },
    ]);
    const dynamic = fixture({
      "settings.gradle.kts": settings,
      "app/build.gradle.kts": `${header}\n${signing}\nval minify = if (flag) 1 else 2\n}`,
    });
    const result = await inspectAndroidSelections({
      projectDirectory: dynamic.root,
      filesystem: dynamic.filesystem,
    });
    expect(result.selections).toEqual([]);
    expect(result.diagnostics).toEqual([{ code: "ANDROID_SELECTION_DYNAMIC_CONFIGURATION" }]);
  });
});

describe("compileSdk", () => {
  test("is carried to the selection from a literal or the version catalog", async () => {
    const { root, filesystem } = fixture({
      "settings.gradle.kts": 'include(":app")',
      "gradle/libs.versions.toml": [
        "[versions]",
        'compileSdk = "35"',
        "[plugins]",
        'android-application = { id = "com.android.application", version = "8.9.0" }',
      ].join("\n"),
      "app/build.gradle.kts": `plugins { alias(libs.plugins.android.application) }
android {
  compileSdk = libs.versions.compileSdk.get().toInt()
  defaultConfig { applicationId = "com.example.app" }
}`,
    });
    const inventory = await inspectAndroidSelections({ projectDirectory: root, filesystem });
    expect(inventory.selections.map((entry) => entry.compileSdk)).toEqual([35]);
  });

  test("is left out when the build file does not state it plainly", async () => {
    const { root, filesystem } = fixture({
      "settings.gradle.kts": 'include(":app")',
      "app/build.gradle.kts": `plugins { id("com.android.application") }
android { compileSdk = findProperty("sdk").toString().toInt()
  defaultConfig { applicationId = "com.example.app" } }`,
    });
    const inventory = await inspectAndroidSelections({ projectDirectory: root, filesystem });
    expect(inventory.selections).toHaveLength(1);
    expect(inventory.selections[0]).not.toHaveProperty("compileSdk");
  });
});
