import { expect, test } from "vitest";
import {
  parseVersionCatalogPlugins,
  parseVersionCatalogVersions,
  staticCompileSdk,
  staticAndroidApplication,
  staticGradleModules,
  tokenizeGradle,
} from "./gradle-static.js";

test("tokenizer preserves literals and ignores comments", () => {
  expect(
    tokenizeGradle(`// id('com.android.application')\nplugins { id("com.android.application") }`),
  ).toBeTruthy();
  expect(staticGradleModules(`/* include ':bad' */\ninclude ':app'`)).toEqual([":app"]);
});

test("requires literal application plugin syntax in plugins block or top-level apply", () => {
  expect(staticAndroidApplication(`val text = "id('com.android.application')"`)).toMatchObject({
    application: false,
  });
  expect(
    staticAndroidApplication(`plugins { alias(libs.plugins.android.application) }`),
  ).toMatchObject({ application: false });
  expect(
    staticAndroidApplication(
      `plugins { id("com.android.application") }\nandroid { defaultConfig { applicationId = "com.example.app" } }`,
    ),
  ).toEqual({ application: true, dynamic: false, applicationId: "com.example.app", variants: [] });
  expect(staticAndroidApplication(`apply plugin: 'com.android.application'`)).toMatchObject({
    application: true,
  });
});

test("rejects dynamic and oversized static metadata", () => {
  const modules = Array.from({ length: 33 }, (_, index) => `':m${index}'`).join(",");
  expect(staticGradleModules(`include(${modules})`)).toBeUndefined();
  expect(
    staticAndroidApplication(
      `plugins { id("com.android.application") }\napplicationId = "com.example." + name`,
    ),
  ).toMatchObject({ dynamic: true });
});

test("reads single-line version catalog plugin entries by their generated accessor path", () => {
  const catalog = parseVersionCatalogPlugins(
    [
      "[versions]",
      'agp = "8.8.0"',
      "[libraries]",
      'core = { module = "x:y" }',
      "[plugins]",
      "# comment",
      'android-application = { id = "com.android.application", version.ref = "agp" }',
      'kotlin_android = { version = "2.0.0", id = "org.jetbrains.kotlin.android" }',
      'short-form = "com.example.short:1.0"',
      "multi-line = {",
      '  id = "ignored.multi.line"',
      "}",
    ].join("\n"),
  );
  expect([...catalog]).toEqual([
    ["android.application", "com.android.application"],
    ["kotlin.android", "org.jetbrains.kotlin.android"],
    ["short.form", "com.example.short"],
  ]);
});

test("compileSdk is read from literals and plain catalog versions without running Gradle", () => {
  const versions = parseVersionCatalogVersions(
    '[versions]\ncompileSdk = "35"\nmin-sdk = "21"\nagp = "8.9.0" # tool\n\n[libraries]\nx = "a:b:1"\n',
  );
  expect(versions.get("compileSdk")).toBe("35");
  expect(versions.get("min.sdk")).toBe("21");
  expect(versions.has("x")).toBe(false);
  expect(staticCompileSdk("android { compileSdk = 34 }")).toBe(34);
  expect(staticCompileSdk("android { compileSdkVersion 33 }")).toBe(33);
  expect(staticCompileSdk("android { compileSdk(35) }")).toBe(35);
  expect(staticCompileSdk("android { compileSdk { version = release(36) } }")).toBe(36);
  expect(
    staticCompileSdk("android { compileSdk = libs.versions.compileSdk.get().toInt() }", versions),
  ).toBe(35);
});

test("a computed, missing or conflicting compileSdk is unknown rather than guessed", () => {
  const versions = new Map([["compileSdk", "35"]]);
  expect(staticCompileSdk("android { compileSdk = project.property('x') }")).toBeNull();
  expect(staticCompileSdk("android { }")).toBeNull();
  expect(
    staticCompileSdk("android { compileSdk = libs.versions.other.get().toInt() }", versions),
  ).toBeNull();
  expect(staticCompileSdk("android { compileSdk = 34 }\nandroid { compileSdk = 35 }")).toBeNull();
  expect(staticCompileSdk("android { compileSdk = 99999 }")).toBeNull();
});
