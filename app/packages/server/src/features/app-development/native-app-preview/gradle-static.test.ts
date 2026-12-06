import { expect, test } from "vitest";
import {
  parseVersionCatalogPlugins,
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
