import path from "node:path";
import { mkdir, realpath, writeFile } from "node:fs/promises";
import { afterEach, expect, test, vi } from "vitest";
import { createSystemNativePreviewDriver } from "./system-driver.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const fixture = vi.hoisted(() => ({
  android: { inspect: vi.fn(), launch: vi.fn() },
  ios: { inspect: vi.fn(), launch: vi.fn() },
  prepare: vi.fn(),
}));
vi.mock("./android-driver.js", () => ({ createSystemAndroidPreviewDriver: () => fixture.android }));
vi.mock("./ios-driver.js", () => ({ createSystemIosPreviewDriver: () => fixture.ios }));
vi.mock("./xctest-build.js", () => ({ createXCTestBuildFactory: () => ({ prepare: vi.fn() }) }));
vi.mock("./xctest-helper.js", () => ({ createXCTestInputBridgeFactory: () => vi.fn() }));
vi.mock("./expo-project.js", async (original) => ({
  ...(await original<typeof import("./expo-project.js")>()),
  createExpoProjectPreparation: () => ({ prepare: fixture.prepare }),
}));

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (!path.basename(root).startsWith("amble-driver-composition-"))
      throw new Error("Unexpected fixture");
    await removeTempDir(root);
  }
  vi.clearAllMocks();
});

test("retains passive Expo targets and explicit project setup alongside native launch", async () => {
  const root = await realpath(
    await createTempDir("amble-driver-composition-", { cleanup: "manual" }),
  );
  roots.push(root);
  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({ dependencies: { expo: "~55.0.0" } }),
  );
  const cli = path.join(root, "node_modules", "expo", "bin");
  await mkdir(cli, { recursive: true });
  await writeFile(path.join(cli, "cli"), "");
  await writeFile(path.join(cli, "..", "package.json"), "{}");
  const driver = createSystemNativePreviewDriver({ managedRoot: root, environment: {} });
  const input = { root, signal: new AbortController().signal, authorize: () => true };
  const inventory = await driver.inspect(input);
  expect(inventory.targets).toContainEqual(expect.objectContaining({ id: "expo_android" }));
  expect(inventory.projectSetup).toMatchObject({ kind: "expo", cliReady: true });
  expect(fixture.prepare).not.toHaveBeenCalled();
  expect(fixture.android.launch).not.toHaveBeenCalled();
  const preparation = { ...input, platform: "android" as const };
  await driver.prepareProject!(preparation);
  expect(fixture.prepare).toHaveBeenCalledExactlyOnceWith(preparation);
  const launch = {
    ...input,
    workspaceId: "workspace",
    targetId: `android_${"a".repeat(24)}`,
    phase: vi.fn(),
  };
  await driver.launch(launch);
  expect(fixture.android.launch).toHaveBeenCalledExactlyOnceWith(launch);
  expect(fixture.ios.launch).not.toHaveBeenCalled();
});

test("denies withdrawn authority before either inspection or native launch", async () => {
  const driver = createSystemNativePreviewDriver({ managedRoot: "/unused", environment: {} });
  const input = { root: "/unused", signal: new AbortController().signal, authorize: () => false };
  await expect(driver.inspect(input)).rejects.toThrow("NATIVE_TARGET_DENIED");
  await expect(
    driver.launch({
      ...input,
      workspaceId: "workspace",
      targetId: `android_${"a".repeat(24)}`,
      phase: vi.fn(),
    }),
  ).rejects.toThrow("NATIVE_TARGET_DENIED");
  expect(fixture.prepare).not.toHaveBeenCalled();
  expect(fixture.android.launch).not.toHaveBeenCalled();
  expect(fixture.ios.launch).not.toHaveBeenCalled();
});

test("composes Flutter only for opted-in actual framework projects", async () => {
  const root = await realpath(
    await createTempDir("amble-driver-composition-", { cleanup: "manual" }),
  );
  roots.push(root);
  await mkdir(path.join(root, "lib"));
  await mkdir(path.join(root, "android/app/src/main"), { recursive: true });
  await writeFile(
    path.join(root, "pubspec.yaml"),
    "name: sample\ndependencies:\n  flutter:\n    sdk: flutter\n",
  );
  await writeFile(path.join(root, "lib/main.dart"), "void main() {}\n");
  await writeFile(path.join(root, "android/app/src/main/AndroidManifest.xml"), "<manifest />");
  fixture.android.inspect.mockResolvedValue({
    targets: [],
    requirements: [],
    setupRequired: false,
  });
  fixture.ios.inspect.mockResolvedValue({ targets: [], requirements: [], setupRequired: false });
  const driver = createSystemNativePreviewDriver({ managedRoot: root, environment: {} });
  const input = { root, signal: new AbortController().signal, authorize: () => true };
  expect((await driver.inspect(input)).targets).toEqual([]);
  const inventory = await driver.inspect({ ...input, includeFlutter: true });
  expect(inventory.targets).toContainEqual(
    expect.objectContaining({ framework: "flutter", platform: "android" }),
  );
  expect(inventory.setupRequired).toBe(true);
  expect(fixture.android.launch).not.toHaveBeenCalled();
});

test("drops optional devices before refusing a list longer than 32", async () => {
  const target = (id: string, optional?: true) => ({
    id,
    platform: "ios" as const,
    label: id,
    variants: [],
    schemes: [],
    ...(optional ? { optional } : {}),
  });
  const inventory = (targets: ReturnType<typeof target>[]) => ({
    targets,
    requirements: [],
    setupRequired: false,
  });
  fixture.android.inspect.mockResolvedValue(
    inventory(Array.from({ length: 26 }, (_, index) => target(`android_${index}`))),
  );
  fixture.ios.inspect.mockResolvedValue(
    inventory([
      ...Array.from({ length: 4 }, (_, index) => target(`phone_${index}`)),
      ...Array.from({ length: 4 }, (_, index) => target(`tablet_${index}`, true)),
    ]),
  );
  const driver = createSystemNativePreviewDriver({ managedRoot: "/unused", environment: {} });
  const result = await driver.inspect({
    root: "/unused",
    signal: new AbortController().signal,
    authorize: () => true,
  });
  expect(result.targets).toHaveLength(32);
  expect(result.targets.map((item) => item.id).slice(-3)).toEqual([
    "phone_3",
    "tablet_0",
    "tablet_1",
  ]);
});
