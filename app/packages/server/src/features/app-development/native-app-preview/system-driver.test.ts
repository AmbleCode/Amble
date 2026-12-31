import { expect, test, vi } from "vitest";
import { composeNativePreviewDrivers } from "./system-driver.js";
import type { NativeWorkspaceDriver } from "./workspace-host.js";

test("keeps readiness platform-scoped and dispatches only opaque native target IDs", async () => {
  const android = {
    inspect: vi.fn(async () => ({
      targets: [],
      requirements: [{ id: "java", label: "Java", status: "ready" as const, detail: "Ready" }],
      setupRequired: false,
    })),
    launch: vi.fn(),
  };
  const ios = {
    inspect: vi.fn(async () => ({
      targets: [],
      requirements: [
        { id: "host", label: "Mac", status: "unsupported" as const, detail: "Requires Mac" },
      ],
      setupRequired: true,
    })),
    launch: vi.fn(),
  };
  const driver = composeNativePreviewDrivers(
    android as NativeWorkspaceDriver,
    ios as NativeWorkspaceDriver,
  );
  const input = { root: "/project", signal: new AbortController().signal, authorize: () => true };
  expect((await driver.inspect(input)).requirements).toMatchObject([
    { platform: "android" },
    { platform: "ios" },
  ]);
  const launch = {
    ...input,
    workspaceId: "workspace",
    targetId: `android_${"a".repeat(24)}`,
    phase: vi.fn(),
  };
  await driver.launch(launch);
  expect(android.launch).toHaveBeenCalledWith(launch);
  expect(ios.launch).not.toHaveBeenCalled();
  await expect(driver.launch({ ...launch, targetId: "android_../../ios" })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
  await expect(driver.launch({ ...launch, authorize: () => false })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
  expect(android.launch).toHaveBeenCalledTimes(1);
});

test("an iPhone and its CarPlay entry both launch on iOS", async () => {
  const ios = { inspect: vi.fn(), launch: vi.fn() };
  const driver = composeNativePreviewDrivers(
    { inspect: vi.fn(), launch: vi.fn() } as NativeWorkspaceDriver,
    ios as NativeWorkspaceDriver,
  );
  const launch = {
    root: "/project",
    workspaceId: "workspace",
    signal: new AbortController().signal,
    authorize: () => true,
    phase: vi.fn(),
  };
  const phone = `ios_${"a".repeat(24)}`;
  await driver.launch({ ...launch, targetId: phone });
  await driver.launch({ ...launch, targetId: `${phone}_carplay` });
  expect(ios.launch).toHaveBeenCalledTimes(2);
  await expect(driver.launch({ ...launch, targetId: `${phone}_other` })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
});

test("merges host device inventories without physical-device records", async () => {
  const android = {
    inspect: vi.fn(),
    inspectDevices: vi.fn(async () => ({
      devices: [
        { id: "android_avd_1", platform: "android" as const, label: "Android emulator · Pixel_8" },
      ],
    })),
    launch: vi.fn(),
  };
  const ios = {
    inspect: vi.fn(),
    inspectDevices: vi.fn(async () => ({
      devices: [{ id: "ios_sim_1", platform: "ios" as const, label: "iPhone 16 / iOS 27.0" }],
    })),
    launch: vi.fn(),
  };
  const driver = composeNativePreviewDrivers(
    android as NativeWorkspaceDriver,
    ios as NativeWorkspaceDriver,
  );
  await expect(
    driver.inspectDevices!({
      root: "/project",
      signal: new AbortController().signal,
      authorize: () => true,
    }),
  ).resolves.toEqual({
    devices: [
      { id: "android_avd_1", platform: "android", label: "Android emulator · Pixel_8" },
      { id: "ios_sim_1", platform: "ios", label: "iPhone 16 / iOS 27.0" },
    ],
  });
});

test("Wear routes to Android and retains its own readiness without requiring a Mac", async () => {
  const android = {
    supportsWearos: true,
    inspect: vi.fn(async () => ({
      targets: [],
      requirements: [
        {
          id: "wear-system-image",
          platform: "wearos" as const,
          label: "Wear image",
          status: "ready" as const,
          detail: "Installed",
        },
      ],
      setupRequired: false,
    })),
    launch: vi.fn(),
  };
  const ios = {
    supportsWatchos: false,
    inspect: vi.fn(async () => ({ targets: [], requirements: [], setupRequired: false })),
    launch: vi.fn(),
  };
  const driver = composeNativePreviewDrivers(
    android as NativeWorkspaceDriver,
    ios as NativeWorkspaceDriver,
  );
  expect(driver.supportsWearos).toBe(true);
  expect(driver.supportsWatchos).toBe(false);
  const input = {
    root: "/project",
    signal: new AbortController().signal,
    authorize: () => true,
    includeWearos: true,
  };
  expect((await driver.inspect(input)).requirements[0]?.platform).toBe("wearos");
  const launch = {
    ...input,
    workspaceId: "workspace",
    targetId: `wearos_${"a".repeat(24)}`,
    phase: vi.fn(),
  };
  await driver.launch(launch);
  expect(android.launch).toHaveBeenCalledWith(launch);
  expect(ios.launch).not.toHaveBeenCalled();
  await expect(driver.launch({ ...launch, targetId: "wearos_../../phone" })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
});
