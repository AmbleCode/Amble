import { expect, test } from "vitest";
import { staticAndroidApplication, staticGradleModules, tokenizeGradle } from "./gradle-static.js";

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
