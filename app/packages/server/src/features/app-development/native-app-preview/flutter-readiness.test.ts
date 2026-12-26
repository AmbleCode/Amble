import path from "node:path";
import { utimes, rm, rename, symlink } from "node:fs/promises";
import { afterEach, expect, test, vi } from "vitest";
import { inspectFlutterReadiness, resolveFlutterSdk } from "./flutter-readiness.js";
import { createFlutterPreviewDriver } from "./flutter-driver.js";
import { pathToFileURL } from "node:url";
import { createFlutterBuildStorage } from "../../native-builds/native-development-workflows/index.js";
import type { ResolvedIosArtifactExportStorage } from "../../native-builds/native-artifact-export/index.js";
import {
  createFlutterFixture,
  removeFlutterFixture,
  flutterFixtureFile,
  installFlutterSdkFixture,
} from "./flutter-test-fixture.js";
import { removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeFlutterFixture(root);
});
async function fixture() {
  const base = await createFlutterFixture();
  roots.push(base);
  await flutterFixtureFile(base, "project/pubspec.yaml", "name: sample\n");
  return {
    root: path.join(base, "project"),
    sdkRoot: path.join(base, "sdk"),
    environment: {},
    platform: process.platform,
    signal: new AbortController().signal,
    authorize: () => true,
  };
}
async function installed(input: Awaited<ReturnType<typeof fixture>>) {
  await installFlutterSdkFixture(input.sdkRoot);
  await flutterFixtureFile(input.root, "pubspec.lock", "packages: {}\n");
  await flutterFixtureFile(
    input.root,
    ".dart_tool/package_config.json",
    JSON.stringify({ configVersion: 2, packages: [{ name: "sample", rootUri: "../" }] }),
  );
  const later = new Date(Date.now() + 2000);
  await utimes(path.join(input.root, ".dart_tool/package_config.json"), later, later);
}
test("absent SDK is missing and invokes no tool bootstrap", async () => {
  const input = await fixture();
  expect(await inspectFlutterReadiness(input)).toMatchObject({
    ready: false,
    requirements: [{ id: "sdk", status: "missing", recovery: "install-flutter" }],
  });
});
test("prepared installed SDK/package evidence can be ready without executing commands", async () => {
  const input = await fixture();
  await installed(input);
  const result = await inspectFlutterReadiness(input);
  expect(result.ready).toBe(true);
  expect(result.requirements.every((row) => row.status === "ready")).toBe(true);
});
test("stale engine stamp and malformed package config stay unknown", async () => {
  const input = await fixture();
  await installed(input);
  await flutterFixtureFile(input.sdkRoot, "bin/cache/engine.stamp", "b".repeat(40));
  await flutterFixtureFile(input.root, ".dart_tool/package_config.json", "not-json");
  const result = await inspectFlutterReadiness(input);
  expect(result.ready).toBe(false);
  expect(result.requirements).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: "engine-artifacts", status: "unknown" }),
      expect.objectContaining({ id: "packages", status: "unknown" }),
    ]),
  );
});
test("existing but stale package evidence and outside-cache references are unknown", async () => {
  const input = await fixture();
  await installed(input);
  await flutterFixtureFile(
    input.root,
    ".dart_tool/package_config.json",
    JSON.stringify({ configVersion: 2, packages: [{ rootUri: "file:///outside-private/" }] }),
  );
  const result = await inspectFlutterReadiness(input);
  expect(result.ready).toBe(false);
  expect(result.requirements.find((row) => row.id === "packages")?.status).not.toBe("ready");
});
test("iOS on another host is unsupported, independently of SDK presence", async () => {
  const input = await fixture();
  const result = await inspectFlutterReadiness({
    ...input,
    platform: "win32",
    targetPlatform: "ios",
  });
  expect(result.requirements).toContainEqual(
    expect.objectContaining({ platform: "ios", status: "unsupported" }),
  );
});
test("revoked authorization is denied rather than reported as missing", async () => {
  const input = await fixture();
  await expect(inspectFlutterReadiness({ ...input, authorize: () => false })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
});
const host =
  process.platform === "darwin"
    ? "darwin-x64"
    : `${process.platform === "win32" ? "windows" : "linux"}-${process.arch}`;
test.each([
  "bin/cache/artifacts",
  "bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf",
  "bin/cache/artifacts/gradle_wrapper/gradlew.bat",
  "bin/cache/artifacts/gradle_wrapper/gradle/wrapper/gradle-wrapper.jar",
  `bin/cache/artifacts/engine/${host}/font-subset${process.platform === "win32" ? ".exe" : ""}`,
  "bin/cache/artifacts/engine/common/flutter_patched_sdk",
  "bin/cache/pkg/flutter_gpu/pubspec.yaml",
  "bin/cache/artifacts/engine/android-arm64-release/flutter.jar",
  "packages/flutter_tools/.dart_tool/package_config.json",
  "packages/flutter_tools/pubspec.yaml",
])(
  "incomplete actual SDK payload %s blocks allocation and runner before launch",
  async (relative) => {
    const input = await fixture();
    await installed(input);
    await flutterFixtureFile(input.root, "android/app/src/main/AndroidManifest.xml", "<manifest/>");
    const native = {
      inspect: vi.fn(async () => ({ targets: [], requirements: [], setupRequired: false })),
      launch: vi.fn(),
    };
    const androidDevice = vi.fn(async () => {
      throw new Error("device must never be allocated");
    });
    const runner = vi.fn(async () => {
      throw new Error("runner must never start");
    });
    const driver = createFlutterPreviewDriver({
      native,
      managedRoot: path.join(path.dirname(input.root), "managed"),
      environment: {},
      platform: process.platform,
      flutterSdkRoot: async () => input.sdkRoot,
      inputBridge: { start: vi.fn() },
      androidDevice,
      runner,
      inspectProject: async () => ({
        name: "sample",
        platforms: ["android"],
        assets: [],
        pubspec: "name: sample",
      }),
    });
    const target = (await driver.inspect({ ...input, includeFlutter: true })).targets[0]!;
    expect(target).toBeDefined();
    const missing = path.resolve(input.sdkRoot, relative);
    expect(missing.startsWith(`${input.sdkRoot}${path.sep}`)).toBe(true);
    await removeTempDir(missing);
    expect(
      (await inspectFlutterReadiness({ ...input, targetPlatform: "android" })).requirements,
    ).toContainEqual(expect.objectContaining({ id: "engine-artifacts", status: "missing" }));
    await expect(
      driver.launch({
        ...input,
        workspaceId: "work",
        targetId: target.id,
        includeFlutter: true,
        phase: vi.fn(),
      }),
    ).rejects.toThrow("NATIVE_PREVIEW_PREPARATION_REQUIRED");
    expect(androidDevice).not.toHaveBeenCalled();
    expect(runner).not.toHaveBeenCalled();
    expect(native.launch).not.toHaveBeenCalled();
  },
);
test("stamp-only SDK and broken SDK tool package roots remain unprepared", async () => {
  const input = await fixture();
  await installed(input);
  await flutterFixtureFile(
    input.sdkRoot,
    "packages/flutter_tools/.dart_tool/package_config.json",
    JSON.stringify({
      configVersion: 2,
      packages: [{ name: "missing", rootUri: "../../../../absent-tool-dependency/" }],
    }),
  );
  expect(
    (await inspectFlutterReadiness(input)).requirements.find((row) => row.id === "engine-artifacts")
      ?.status,
  ).not.toBe("ready");
  const artifacts = path.join(input.sdkRoot, "bin/cache/artifacts");
  expect(artifacts.startsWith(`${input.sdkRoot}${path.sep}`)).toBe(true);
  await removeTempDir(artifacts);
  const result = await inspectFlutterReadiness(input);
  expect(result.ready).toBe(false);
  expect(result.requirements).toContainEqual(
    expect.objectContaining({ id: "engine-artifacts", status: "missing" }),
  );
});
test("stale SDK tool preparation and unresolved tool dependencies never report a ready cache", async () => {
  const input = await fixture();
  await installed(input);
  await flutterFixtureFile(
    input.sdkRoot,
    "packages/flutter_tools/.dart_tool/package_config.json",
    "not-json",
  );
  expect((await inspectFlutterReadiness(input)).requirements).toContainEqual(
    expect.objectContaining({ id: "engine-artifacts", status: "unknown" }),
  );
  await flutterFixtureFile(
    input.sdkRoot,
    "packages/flutter_tools/.dart_tool/package_config.json",
    JSON.stringify({ configVersion: 2, packages: [{ name: "flutter_tools", rootUri: "../../" }] }),
  );
  const later = new Date(Date.now() + 5000);
  await utimes(path.join(input.sdkRoot, "packages/flutter_tools/pubspec.yaml"), later, later);
  expect((await inspectFlutterReadiness(input)).requirements).toContainEqual(
    expect.objectContaining({ id: "engine-artifacts", status: "unknown" }),
  );
});
test("iOS cache requires all cached build modes, licenses and universal USB tool payloads", async () => {
  const input = await fixture();
  await installed(input);
  await installFlutterSdkFixture(input.sdkRoot, "darwin");
  await flutterFixtureFile(input.root, "ios/Runner/Info.plist", "<plist/>");
  const prepared = { ...input, platform: "darwin" as const, targetPlatform: "ios" as const };
  expect((await inspectFlutterReadiness(prepared)).ready).toBe(true);
  const profile = path.join(input.sdkRoot, "bin/cache/artifacts/engine/ios-profile/LICENSE");
  await rm(profile);
  expect((await inspectFlutterReadiness(prepared)).ready).toBe(false);
  await flutterFixtureFile(
    input.sdkRoot,
    "bin/cache/artifacts/engine/ios-profile/LICENSE",
    "license",
  );
  const proxy = path.join(input.sdkRoot, "bin/cache/artifacts/libusbmuxd/iproxy");
  await rm(proxy);
  expect((await inspectFlutterReadiness(prepared)).ready).toBe(false);
});
test("canonical SDK alias cannot resolve inside project; installed external SDK aliases remain valid", async () => {
  const input = await fixture();
  await installed(input);
  const alias = path.join(path.dirname(input.root), "sdk-alias");
  await symlink(input.sdkRoot, alias, process.platform === "win32" ? "junction" : "dir");
  expect((await resolveFlutterSdk({ ...input, sdkRoot: alias }))?.root).toBe(input.sdkRoot);
  await rm(alias);
  const nested = path.join(input.root, ".sdk");
  await rename(input.sdkRoot, nested);
  await symlink(nested, alias, process.platform === "win32" ? "junction" : "dir");
  expect(await resolveFlutterSdk({ ...input, sdkRoot: alias })).toBeNull();
});
test("real external package preparation survives repeated generic storage admission", async () => {
  const input = await fixture();
  await installed(input);
  const base = path.dirname(input.root),
    cache = path.join(base, "existing-pub-cache");
  const dependency = path.join(cache, "hosted/pub.dev/prepared_dependency-1.0.0");
  await flutterFixtureFile(dependency, "pubspec.yaml", "name: prepared_dependency\n");
  await flutterFixtureFile(
    input.root,
    ".dart_tool/package_config.json",
    JSON.stringify({
      configVersion: 2,
      packages: [
        { name: "sample", rootUri: "../" },
        { name: "prepared_dependency", rootUri: pathToFileURL(`${dependency}${path.sep}`).href },
      ],
    }),
  );
  const later = new Date(Date.now() + 2000);
  await utimes(path.join(input.root, ".dart_tool/package_config.json"), later, later);
  const environment = { PUB_CACHE: cache };
  expect((await inspectFlutterReadiness({ ...input, environment })).ready).toBe(true);
  let operation = 0;
  const prepare: typeof import("../../native-builds/native-artifact-export/index.js").prepareConfiguredNativeBuildStorage =
    async () => {
      const owned = path.join(base, `operation-${++operation}`);
      const layout: ResolvedIosArtifactExportStorage = {
        workspaceRoot: input.root,
        taskName: "task",
        outputRoot: path.join(owned, "output"),
        derivedDataPath: path.join(owned, "derived"),
        sourcePackagesPath: path.join(owned, "packages"),
        resultBundlePath: path.join(owned, "result"),
        tmpRoot: path.join(owned, "tmp"),
        cacheRoot: path.join(owned, "cache"),
        symroot: path.join(owned, "products"),
        objroot: path.join(owned, "objects"),
        archivePath: path.join(owned, "archive"),
      };
      return layout;
    };
  const provider = createFlutterBuildStorage({
    directory: path.join(base, "configured"),
    environment,
    homeDir: base,
    prepare,
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    const recipe = await provider({ ...input, managedRoot: path.join(base, "managed") });
    const ready = await inspectFlutterReadiness({
      ...input,
      environment: { ...environment, ...recipe.environment },
    });
    expect(ready.requirements.find((row) => row.id === "packages")?.status).toBe("ready");
    expect(ready.ready).toBe(true);
  }
  // A replacement cache cannot grant access to an unrelated previously prepared package root.
  const replaced = await inspectFlutterReadiness({
    ...input,
    environment: { PUB_CACHE: path.join(base, "unrelated-cache") },
  });
  expect(replaced.requirements.find((row) => row.id === "packages")?.status).toBe("unknown");
});
