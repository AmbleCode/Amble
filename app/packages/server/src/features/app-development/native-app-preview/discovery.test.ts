import { mkdir, realpath, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { inspectNativeProjectStructure } from "./discovery.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];

async function fixture(): Promise<string> {
  const root = await createTempDir("amble-native-preview-", { cleanup: "manual" });
  roots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

test("discovers native Android and Swift projects without executing them", async () => {
  const root = await fixture();
  await mkdir(path.join(root, "android"));
  await writeFile(path.join(root, "android", "settings.gradle.kts"), 'rootProject.name = "Demo"\n');
  await mkdir(path.join(root, "ios", "Demo.xcodeproj"), { recursive: true });

  await expect(inspectNativeProjectStructure(root)).resolves.toEqual({
    rootPath: await realpath(root),
    targets: [
      {
        platform: "android",
        kind: "android-gradle",
        projectPath: "android",
        displayName: path.basename(root),
      },
      {
        platform: "ios",
        kind: "ios-xcode-project",
        projectPath: "ios/Demo.xcodeproj",
        displayName: "Demo",
      },
    ],
  });
});

test("discovers a Capacitor Xcode project in ios/App next to its Android project", async () => {
  const root = await fixture();
  await mkdir(path.join(root, "android"));
  await writeFile(path.join(root, "android", "settings.gradle"), 'rootProject.name = "Demo"\n');
  await mkdir(path.join(root, "ios", "App", "App.xcodeproj"), { recursive: true });

  const { targets } = await inspectNativeProjectStructure(root);
  expect(targets.map((target) => [target.platform, target.projectPath])).toEqual([
    ["android", "android"],
    ["ios", "ios/App/App.xcodeproj"],
  ]);
});

test("prefers an Xcode workspace over its generated project", async () => {
  const root = await fixture();
  await mkdir(path.join(root, "Demo.xcodeproj"));
  await mkdir(path.join(root, "Demo.xcworkspace"));

  expect((await inspectNativeProjectStructure(root)).targets).toEqual([
    {
      platform: "ios",
      kind: "ios-xcode-workspace",
      projectPath: "Demo.xcworkspace",
      displayName: "Demo",
    },
  ]);
});

test("detects a watch-only Xcode scheme without changing preview inventories", async () => {
  const root = await fixture();
  const project = path.join(root, "Watch.xcodeproj");
  await mkdir(path.join(project, "xcshareddata", "xcschemes"), { recursive: true });
  await writeFile(
    path.join(project, "project.pbxproj"),
    [
      "{",
      "  objects = {",
      "    AAAAAAAAAAAAAAAAAAAAAAAA = { isa = PBXNativeTarget; buildConfigurationList = BBBBBBBBBBBBBBBBBBBBBBBB; };",
      "    BBBBBBBBBBBBBBBBBBBBBBBB = { buildConfigurations = ( CCCCCCCCCCCCCCCCCCCCCCCC ); };",
      "    CCCCCCCCCCCCCCCCCCCCCCCC = { buildSettings = { SDKROOT = watchos; }; name = Debug; };",
      "  };",
      "}",
    ].join("\n"),
  );
  await writeFile(
    path.join(project, "xcshareddata", "xcschemes", "Watch.xcscheme"),
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      "<Scheme>",
      '  <LaunchAction buildConfiguration="Debug">',
      "    <BuildableProductRunnable>",
      '      <BuildableReference BuildableIdentifier="primary" BuildableName="Watch.app" BlueprintIdentifier="AAAAAAAAAAAAAAAAAAAAAAAA" ReferencedContainer="container:Watch.xcodeproj" />',
      "    </BuildableProductRunnable>",
      "  </LaunchAction>",
      "</Scheme>",
    ].join("\n"),
  );

  expect(
    (await inspectNativeProjectStructure(root, { detectApplePlatforms: true })).targets,
  ).toEqual([
    {
      platform: "watchos",
      kind: "ios-xcode-project",
      projectPath: "Watch.xcodeproj",
      displayName: "Watch",
    },
  ]);
  // A preview inventory keeps the historical platform; only the requested detection changes it.
  expect((await inspectNativeProjectStructure(root)).targets[0]?.platform).toBe("ios");
});

test("does not follow a linked native directory outside the selected project", async () => {
  const root = await fixture();
  const outside = await fixture();
  await writeFile(path.join(outside, "settings.gradle"), "outside\n");
  await symlink(outside, path.join(root, "android"), "junction");

  expect((await inspectNativeProjectStructure(root)).targets).toEqual([]);
});

test("rejects marker directories and Xcode-shaped regular files", async () => {
  const root = await fixture();
  await mkdir(path.join(root, "settings.gradle"));
  await writeFile(path.join(root, "Demo.xcodeproj"), "not a project directory");
  expect((await inspectNativeProjectStructure(root)).targets).toEqual([]);
});

test("refuses oversized directories instead of silently returning a partial inventory", async () => {
  const root = await fixture();
  for (let offset = 0; offset < 4097; offset += 64) {
    await Promise.all(
      Array.from({ length: Math.min(64, 4097 - offset) }, (_, index) =>
        writeFile(path.join(root, `entry-${offset + index}`), ""),
      ),
    );
  }
  await expect(inspectNativeProjectStructure(root)).rejects.toThrow("supported directory size");
});
