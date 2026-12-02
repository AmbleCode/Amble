import { expect, test } from "vitest";
import { classifyNativePreviewChange } from "./change-classification.js";

test.each(["create", "update", "delete"] as const)(
  "live %s JavaScript and web assets never request native compilation",
  (type) => {
    for (const path of [
      "src/App.tsx",
      "app/new-screen.tsx",
      "assets/logo.png",
      "src/style.css",
      "src/content.json",
    ])
      expect(classifyNativePreviewChange({ path, type }, { expo: true, updateMode: "live" })).toBe(
        "refresh",
      );
  },
);
test("a rename preserves the old deletion and new creation decisions", () => {
  expect(classifyNativePreviewChange({ path: "src/Old.swift", type: "delete" })).toBe("rebuild");
  expect(classifyNativePreviewChange({ path: "src/New.swift", type: "create" })).toBe("rebuild");
});
test("bundled JavaScript edits rebuild but documentation does not", () => {
  expect(
    classifyNativePreviewChange(
      { path: "src/App.tsx", type: "update" },
      { expo: true, updateMode: "bundled" },
    ),
  ).toBe("rebuild");
  expect(
    classifyNativePreviewChange(
      { path: "README.md", type: "update" },
      { expo: true, updateMode: "bundled" },
    ),
  ).toBe("none");
});
test.each([
  "package.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "app.json",
  "app.config.ts",
  "plugins/with-camera.js",
  "ios/Podfile.lock",
])("%s requires explicit native reconciliation", (path) => {
  expect(
    classifyNativePreviewChange({ path, type: "delete" }, { expo: true, updateMode: "live" }),
  ).toBe("prepare");
});
test.each(["metro.config.js", "babel.config.cjs", ".env.local"])(
  "%s restarts the live packager",
  (path) => {
    expect(
      classifyNativePreviewChange({ path, type: "update" }, { expo: true, updateMode: "live" }),
    ).toBe("restart-packager");
  },
);
test.each([
  "android/app/src/main/res/raw/audio.mp3",
  "ios/Assets.xcassets/App.imageset/Contents.json",
  "gradle/libs.versions.toml",
  "ios/App/Info.plist",
])("native source %s rebuilds in live mode", (path) => {
  expect(
    classifyNativePreviewChange({ path, type: "create" }, { expo: true, updateMode: "live" }),
  ).toBe("rebuild");
});
test.each([
  "../../secret.swift",
  "C:\\private\\Main.swift",
  "/outside/Main.swift",
  "ios/Pods/Vendor.swift",
  "android/app/build/New.kt",
  ".expo/types/router.d.ts",
  "node_modules/package/Native.swift",
  "src/\0file.swift",
])("rejects unsafe or generated path %s", (path) => {
  expect(
    classifyNativePreviewChange({ path, type: "update" }, { expo: true, updateMode: "bundled" }),
  ).toBe("none");
});
