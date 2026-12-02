import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createFlutterPreviewDriver } from "./flutter-driver.js";
import type { FlutterProject } from "./flutter-project.js";
import type { FlutterDevice, FlutterBuildStorage } from "./flutter-device.js";
import type { FlutterReadinessInput } from "./flutter-readiness.js";
import { createFlutterFixture, removeFlutterFixture } from "./flutter-test-fixture.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeFlutterFixture(root);
});
async function fixture() {
  const root = await createFlutterFixture();
  roots.push(root);
  const controller = new AbortController();
  const input = { root, signal: controller.signal, authorize: () => true };
  const metadata: FlutterProject = {
    name: "sample",
    platforms: ["android"],
    assets: ["assets/"],
    pubspec: "name: sample",
  };
  const native = {
    inspect: vi.fn(async () => ({ targets: [], requirements: [], setupRequired: false })),
    launch: vi.fn(),
  };
  const runner = {
    signal: new AbortController().signal,
    stop: vi.fn(async () => {}),
    reload: vi.fn(async () => {}),
    confirmApplicationIdentity: vi.fn(),
    reattach: vi.fn(async () => {}),
  };
  const device: FlutterDevice = {
    ...input,
    deviceId: "emulator-5600",
    environment: {},
    verify: vi.fn(async () => true),
    stop: vi.fn(async () => {}),
    bindApplication: vi.fn(async () => ({
      applicationId: "dev.example.sample",
      view: { viewport: { width: 320, height: 640 }, capture: vi.fn() },
    })),
  };
  const options = {
    native,
    managedRoot: path.join(root, "managed"),
    environment: {},
    inputBridge: { start: vi.fn() },
    platform: "win32" as const,
    inspectProject: vi.fn(async () => metadata),
    readiness: vi.fn(async (_input: FlutterReadinessInput) => ({ ready: true, requirements: [] })),
    resolveSdk: vi.fn(async () => ({
      root: "/sdk",
      dart: "/sdk/dart",
      snapshot: "/sdk/flutter_tools.snapshot",
    })),
    runner: vi.fn(async () => runner),
    androidDevice: vi.fn(async () => device),
    assertFlutterBuildStorage: vi.fn(async () => {}),
  };
  const driver = createFlutterPreviewDriver(options);
  return { root, input, metadata, native, runner, device, options, driver, controller };
}
test("legacy inspection and native launch delegate unchanged", async () => {
  const f = await fixture();
  await f.driver.inspect(f.input);
  expect(f.options.inspectProject).not.toHaveBeenCalled();
  const launch = { ...f.input, workspaceId: "work", targetId: "android_existing", phase: vi.fn() };
  await f.driver.launch(launch);
  expect(f.native.launch).toHaveBeenCalledExactlyOnceWith(launch);
});
test("opted Flutter target performs one Flutter run against an owned device, with artifact identity", async () => {
  const f = await fixture();
  const inventory = await f.driver.inspect({ ...f.input, includeFlutter: true });
  const target = inventory.targets[0]!;
  expect(target).toMatchObject({ framework: "flutter", platform: "android" });
  const running = await f.driver.launch({
    ...f.input,
    workspaceId: "work",
    targetId: target.id,
    includeFlutter: true,
    phase: vi.fn(),
  });
  expect(f.native.launch).not.toHaveBeenCalled();
  expect(f.options.runner).toHaveBeenCalledOnce();
  expect(f.runner.confirmApplicationIdentity).toHaveBeenCalledExactlyOnceWith("dev.example.sample");
  expect(f.options.assertFlutterBuildStorage).toHaveBeenCalledOnce();
  await expect(
    running.applyChanges!(
      {
        action: "hot-reload",
        changes: [{ path: "lib/main.dart", type: "update" }],
        truncated: false,
      },
      f.input.signal,
    ),
  ).resolves.toEqual({ outcome: "reloaded" });
  await expect(
    running.applyChanges!({ action: "rebuild", changes: [], truncated: false }, f.input.signal),
  ).resolves.toEqual({ outcome: "restart-required" });
  await expect(
    running.applyChanges!({ action: "prepare", changes: [], truncated: false }, f.input.signal),
  ).resolves.toEqual({ outcome: "preparation-required" });
  await running.stop();
  await running.stop();
  expect(f.runner.stop).toHaveBeenCalledOnce();
  expect(f.device.stop).toHaveBeenCalledOnce();
});
test("unopted target, absent preparation and withdrawn authority cannot allocate a device", async () => {
  const f = await fixture();
  const target = (await f.driver.inspect({ ...f.input, includeFlutter: true })).targets[0]!;
  await expect(
    f.driver.launch({ ...f.input, workspaceId: "work", targetId: target.id, phase: vi.fn() }),
  ).rejects.toThrow("NATIVE_TARGET_DENIED");
  f.options.readiness.mockResolvedValue({ ready: false, requirements: [] });
  await expect(
    f.driver.launch({
      ...f.input,
      workspaceId: "work",
      targetId: target.id,
      includeFlutter: true,
      phase: vi.fn(),
    }),
  ).rejects.toThrow("NATIVE_PREVIEW_PREPARATION_REQUIRED");
  expect(f.options.androidDevice).not.toHaveBeenCalled();
});
test("failed reload preserves the app and runner startup failure releases device", async () => {
  const f = await fixture();
  const target = (await f.driver.inspect({ ...f.input, includeFlutter: true })).targets[0]!;
  const running = await f.driver.launch({
    ...f.input,
    workspaceId: "work",
    targetId: target.id,
    includeFlutter: true,
    phase: vi.fn(),
  });
  f.runner.reload.mockRejectedValueOnce(new Error("NATIVE_PREVIEW_FAILED"));
  await expect(running.reload!("hot-reload", f.input.signal)).rejects.toThrow();
  expect(f.device.stop).not.toHaveBeenCalled();
  await running.stop();
  f.options.runner.mockRejectedValueOnce(new Error("NATIVE_PREVIEW_FAILED"));
  await expect(
    f.driver.launch({
      ...f.input,
      workspaceId: "work",
      targetId: target.id,
      includeFlutter: true,
      phase: vi.fn(),
    }),
  ).rejects.toThrow();
  expect(f.device.stop).toHaveBeenCalledTimes(2);
});
test("driver forwards framework-aware source classification and denies late revocation", async () => {
  const f = await fixture();
  const target = (await f.driver.inspect({ ...f.input, includeFlutter: true })).targets[0]!;
  expect(
    f.driver.classifyChange!({
      targetId: target.id,
      change: { path: "lib/new.dart", type: "create" },
    }),
  ).toBe("hot-reload");
  f.options.androidDevice.mockImplementationOnce(async () => {
    f.controller.abort();
    return f.device;
  });
  await expect(
    f.driver.launch({
      ...f.input,
      workspaceId: "work",
      targetId: target.id,
      includeFlutter: true,
      phase: vi.fn(),
    }),
  ).rejects.toThrow();
  expect(f.device.stop).toHaveBeenCalledOnce();
  expect(f.options.runner).not.toHaveBeenCalled();
});

test("cancellation waits for startup process cleanup before releasing the device", async () => {
  const f = await fixture();
  const target = (await f.driver.inspect({ ...f.input, includeFlutter: true })).targets[0]!;
  let rejectStartup!: (error: Error) => void;
  f.options.runner.mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        rejectStartup = reject;
      }),
  );
  const starting = f.driver.launch({
    ...f.input,
    workspaceId: "work",
    targetId: target.id,
    includeFlutter: true,
    phase: vi.fn(),
  });
  const rejection = expect(starting).rejects.toThrow();
  await vi.waitFor(() => expect(f.options.runner).toHaveBeenCalledOnce());
  f.controller.abort();
  await Promise.resolve();
  expect(f.device.stop).not.toHaveBeenCalled();
  rejectStartup(new Error("NATIVE_TARGET_DENIED"));
  await rejection;
  expect(f.device.stop).toHaveBeenCalledOnce();
});
test("storage admission supplies external roots/caches and actual launcher, denying mismatched cwd", async () => {
  const f = await fixture();
  const target = (await f.driver.inspect({ ...f.input, includeFlutter: true })).targets[0]!;
  const bridge = vi.fn((_storage: FlutterBuildStorage) => f.options.inputBridge);
  const storage = {
    managedRoot: path.join(f.root, "external-managed"),
    environment: { GRADLE_USER_HOME: "/external/gradle", OPENAI_API_KEY: "never-forward" },
    launcher: {
      executable: path.join(f.root, "verified-launcher"),
      args: ["run", "task", "--"],
      workspaceRoot: f.root,
    },
  };
  const driver = createFlutterPreviewDriver({
    ...f.options,
    prepareFlutterBuildStorage: async () => storage,
    createFlutterInputBridge: bridge,
  });
  const running = await driver.launch({
    ...f.input,
    workspaceId: "work",
    targetId: target.id,
    includeFlutter: true,
    phase: vi.fn(),
  });
  expect(f.options.runner).toHaveBeenCalledWith(
    expect.objectContaining({ launcher: storage.launcher }),
  );
  expect(bridge.mock.calls[0]?.[0]).toMatchObject({
    managedRoot: storage.managedRoot,
    environment: { GRADLE_USER_HOME: "/external/gradle" },
  });
  expect(bridge.mock.calls[0]?.[0].environment).not.toHaveProperty("OPENAI_API_KEY");
  await running.stop();
  const denied = createFlutterPreviewDriver({
    ...f.options,
    prepareFlutterBuildStorage: async () => ({
      ...storage,
      launcher: { ...storage.launcher, workspaceRoot: path.dirname(f.root) },
    }),
  });
  f.options.androidDevice.mockClear();
  await expect(
    denied.launch({
      ...f.input,
      workspaceId: "work",
      targetId: target.id,
      includeFlutter: true,
      phase: vi.fn(),
    }),
  ).rejects.toThrow("NATIVE_PREVIEW_UNAVAILABLE");
  expect(f.options.androidDevice).not.toHaveBeenCalled();
});
test("passive readiness uses the same admitted cache policy and reports unavailable policy as unknown", async () => {
  const f = await fixture();
  const inspectStorage = vi.fn(async () => ({
    PUB_CACHE: "/prepared/external/pub",
    OPENAI_API_KEY: "never-forward",
  }));
  const driver = createFlutterPreviewDriver({
    ...f.options,
    inspectFlutterBuildStorage: inspectStorage,
  });
  await driver.inspect({ ...f.input, includeFlutter: true });
  expect(f.options.readiness).toHaveBeenCalledWith(
    expect.objectContaining({
      environment: expect.objectContaining({ PUB_CACHE: "/prepared/external/pub" }),
    }),
  );
  expect(f.options.readiness.mock.calls[0]?.[0].environment).not.toHaveProperty("OPENAI_API_KEY");
  f.options.readiness.mockClear();
  inspectStorage.mockRejectedValueOnce(new Error("unverified policy"));
  const inventory = await driver.inspect({ ...f.input, includeFlutter: true });
  expect(inventory.targets).toHaveLength(1);
  expect(inventory.requirements).toContainEqual(
    expect.objectContaining({ id: "flutter-build-storage", status: "unknown" }),
  );
  expect(inventory.setupRequired).toBe(true);
  expect(f.options.readiness).not.toHaveBeenCalled();
  inspectStorage.mockClear();
  await driver.inspect(f.input);
  expect(inspectStorage).not.toHaveBeenCalled();
});
