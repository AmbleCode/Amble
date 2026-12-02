import { expect, test } from "vitest";
import { classifyFlutterChange } from "./flutter-changes.js";

test.each(["create", "update", "delete"] as const)(
  "Dart and declared assets %s use hot reload",
  (type) => {
    expect(classifyFlutterChange({ path: "lib/new.dart", type }, [])).toBe("hot-reload");
    expect(classifyFlutterChange({ path: "assets/new.png", type }, ["assets/"])).toBe("hot-reload");
    expect(classifyFlutterChange({ path: "unrelated/new.png", type }, ["assets/"])).toBe("none");
  },
);
test.each([
  "pubspec.yaml",
  "pubspec.lock",
  ".dart_tool/package_config.json",
  ".flutter-plugins-dependencies",
  "ios/Podfile.lock",
])("%s requires preparation", (path) => {
  expect(classifyFlutterChange({ path, type: "update" }, [])).toBe("prepare");
});
test.each(["ios/Runner/AppDelegate.swift", "android/app/build.gradle.kts", "native/plugin.cpp"])(
  "%s needs native rebuild",
  (path) => {
    expect(classifyFlutterChange({ path, type: "update" }, [])).toBe("rebuild");
  },
);
test.each([
  "build/app/intermediates/a.dart",
  ".dart_tool/flutter_build/a.dart",
  "ios/Flutter/Generated.xcconfig",
  "ios/.symlinks/plugins/a.dart",
  "android/local.properties",
  "../../outside.dart",
  "C:/private.dart",
])("%s cannot create a rebuild loop or escape classification", (path) => {
  expect(classifyFlutterChange({ path, type: "update" }, [])).toBe("none");
});
test("a rename's deletion and creation are independently eligible", () => {
  expect(
    ["lib/old.dart", "lib/renamed.dart"].map((path) =>
      classifyFlutterChange({ path, type: path.includes("old") ? "delete" : "create" }, []),
    ),
  ).toEqual(["hot-reload", "hot-reload"]);
});
