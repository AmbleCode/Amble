import path from "node:path";
import { expect, test, vi } from "vitest";
import { createAndroidTargetLease, AndroidTargetError } from "./android-target.js";

const options = () => {
  const sdkRoot = path.resolve("test-sdk");
  const avdHome = path.resolve("test-avd");
  const run = vi.fn(async (_executable: string, args: readonly string[]) => {
    if (args[0] === "devices")
      return { exitCode: 0, stdout: "List of devices attached\n", stderr: "" };
    if (args.includes("wait-for-device")) return { exitCode: 0, stdout: "", stderr: "" };
    if (args.includes("getprop")) return { exitCode: 0, stdout: "1\n", stderr: "" };
    if (args.includes("emu") && args.includes("kill"))
      return { exitCode: 0, stdout: "OK\n", stderr: "" };
    return { exitCode: 0, stdout: "AmbleTestAvd\n", stderr: "" };
  });
  const stop = vi.fn(async () => undefined);
  const stream = { on: vi.fn(), off: vi.fn() };
  const spawn = vi.fn(
    () => ({ stop, stdout: stream, stderr: stream, on: vi.fn(), off: vi.fn() }) as never,
  );
  return {
    sdkRoot,
    avdHome,
    avdName: "AmbleTestAvd",
    serial: "emulator-5580",
    emulatorPort: 5580,
    filesystem: {
      realpath: vi.fn(async (value: string) => value),
      readFile: vi.fn(async () => `path=${path.join(avdHome, "AmbleTestAvd.avd")}\n`),
    },
    run,
    spawn,
    stop,
    portOccupied: vi.fn(async () => false),
    pollIntervalMs: 1,
    bootTimeoutMs: 100,
  };
};

test("rejects occupied serial or port before spawning an emulator", async () => {
  const occupied = options();
  occupied.portOccupied.mockResolvedValue(true);
  const target = createAndroidTargetLease(occupied);
  await expect(
    target.acquire(new AbortController().signal),
  ).rejects.toMatchObject<AndroidTargetError>({
    code: "ANDROID_TARGET_OCCUPIED",
  });
  expect(occupied.spawn).not.toHaveBeenCalled();
  const serial = options();
  serial.run.mockImplementation(async (_executable, args) =>
    args[0] === "devices"
      ? { exitCode: 0, stdout: "List of devices attached\nemulator-5580\tdevice\n", stderr: "" }
      : { exitCode: 0, stdout: "", stderr: "" },
  );
  await expect(
    createAndroidTargetLease(serial).acquire(new AbortController().signal),
  ).rejects.toMatchObject({
    code: "ANDROID_TARGET_OCCUPIED",
  });
  expect(serial.spawn).not.toHaveBeenCalled();
});

test("rejects an already-aborted acquire before probing or spawning", async () => {
  const fixture = options();
  const controller = new AbortController();
  controller.abort();
  await expect(createAndroidTargetLease(fixture).acquire(controller.signal)).rejects.toMatchObject({
    code: "ANDROID_TARGET_CANCELLED",
  });
  expect(fixture.run).not.toHaveBeenCalled();
  expect(fixture.spawn).not.toHaveBeenCalled();
});

test("uses the default bounded node port probe for console and adjacent ADB ports", async () => {
  const fixture = options();
  fixture.emulatorPort = 5554;
  fixture.serial = "emulator-5554";
  fixture.portOccupied = undefined;
  const target = createAndroidTargetLease(fixture);
  await target.acquire(new AbortController().signal);
  await target.release();
  expect(fixture.spawn).toHaveBeenCalledTimes(1);
});

test.each([
  { platform: "linux", emulator: "emulator", adb: "adb" },
  { platform: "darwin", emulator: "emulator", adb: "adb" },
  { platform: "win32", emulator: "emulator.exe", adb: "adb.exe" },
] as const)(
  "owns an explicitly configured AVD, verifies identity, boots and releases it on $platform",
  async ({ platform, emulator, adb }) => {
    const fixture = { ...options(), platform };
    const target = createAndroidTargetLease(fixture);
    await target.acquire(new AbortController().signal);
    expect(fixture.spawn).toHaveBeenCalledWith(
      path.join(fixture.sdkRoot, "emulator", emulator),
      ["-avd", "AmbleTestAvd", "-port", "5580", "-no-snapshot", "-no-window", "-no-audio"],
      expect.objectContaining({
        env: expect.objectContaining({ ANDROID_AVD_HOME: fixture.avdHome }),
      }),
    );
    expect(await target.verifyOwnedTarget(new AbortController().signal)).toBe(true);
    await target.release();
    expect(fixture.stop).toHaveBeenCalledTimes(1);
    expect(fixture.run.mock.calls.some((call) => call[1].includes("kill"))).toBe(true);
    expect(fixture.run.mock.calls.length).toBeGreaterThan(0);
    expect(
      fixture.run.mock.calls.every(
        ([executable]) => executable === path.join(fixture.sdkRoot, "platform-tools", adb),
      ),
    ).toBe(true);
  },
);

test("clears the Wear OS first-boot screens after boot and before the app", async () => {
  const fixture = { ...options(), wearos: true };
  const target = createAndroidTargetLease(fixture);
  await target.acquire(new AbortController().signal);
  const shellCalls = fixture.run.mock.calls
    .map(([, args]) => args)
    .filter((args) => args[0] === "-s" && args[2] === "shell")
    .map((args) => args.slice(3).join(" "));
  expect(shellCalls).toContain("dumpsys battery unplug");
  expect(shellCalls).toContain("wm dismiss-keyguard");
  expect(shellCalls).toContain("input keyevent 224");
  expect(shellCalls.at(-1)).toBe("input keyevent 3");
  await target.release();
});

test("leaves a phone emulator's system UI alone", async () => {
  const fixture = options();
  const target = createAndroidTargetLease(fixture);
  await target.acquire(new AbortController().signal);
  const shellCalls = fixture.run.mock.calls
    .map(([, args]) => args)
    .filter((args) => args[0] === "-s" && args[2] === "shell")
    .map((args) => args.slice(3).join(" "));
  expect(shellCalls).not.toContain("dumpsys battery unplug");
  await target.release();
});

test("cancels boot and stops the owned process", async () => {
  const fixture = options();
  fixture.run.mockImplementation(async (_executable, args, commandOptions) => {
    if (args[0] === "devices" || args.includes("wait-for-device"))
      return { exitCode: 0, stdout: "", stderr: "" };
    if (args.includes("emu")) return { exitCode: 0, stdout: "AmbleTestAvd\n", stderr: "" };
    commandOptions.signal.addEventListener("abort", () => undefined);
    return { exitCode: 0, stdout: "0\n", stderr: "" };
  });
  const controller = new AbortController();
  const target = createAndroidTargetLease({ ...fixture, bootTimeoutMs: 30_000 });
  const pending = target.acquire(controller.signal);
  await new Promise((resolve) => setTimeout(resolve, 5));
  controller.abort();
  await expect(pending).rejects.toMatchObject({ code: "ANDROID_TARGET_CANCELLED" });
  expect(fixture.stop).toHaveBeenCalledTimes(1);
});

test("allows cold registration the boot deadline while keeping normal ADB commands short", async () => {
  const fixture = options();
  const target = createAndroidTargetLease({
    ...fixture,
    timeoutMs: 30_000,
    bootTimeoutMs: 180_000,
  });
  await target.acquire(new AbortController().signal);
  expect(fixture.run).toHaveBeenCalledWith(
    expect.any(String),
    ["-s", fixture.serial, "wait-for-device"],
    expect.objectContaining({ timeoutMs: 180_000 }),
  );
  expect(fixture.run).toHaveBeenCalledWith(
    expect.any(String),
    ["-s", fixture.serial, "shell", "getprop", "sys.boot_completed"],
    expect.objectContaining({ timeoutMs: 30_000 }),
  );
  await target.release();
});

test("rejects unsafe target identity before any host process starts", () => {
  expect(() =>
    createAndroidTargetLease({ ...options(), serial: "emulator-5581", emulatorPort: 5581 }),
  ).toThrow("ANDROID_TARGET_INVALID");
});

test("denies unsupported hosts and AVD paths that resolve outside the owned home", async () => {
  expect(() =>
    createAndroidTargetLease({ ...options(), platform: "freebsd" as NodeJS.Platform }),
  ).toThrow("ANDROID_TARGET_INVALID");
  const escaped = options();
  escaped.filesystem.realpath.mockImplementation(async (value: string) =>
    value.endsWith("AmbleTestAvd.ini") ? "C:\\Other\\AmbleTestAvd.ini" : value,
  );
  await expect(
    createAndroidTargetLease(escaped).acquire(new AbortController().signal),
  ).rejects.toMatchObject({
    code: "ANDROID_TARGET_INVALID",
  });
  expect(escaped.spawn).not.toHaveBeenCalled();
  const redirected = options();
  redirected.filesystem.readFile = vi.fn(async () => "path=C:\\Other\\AmbleTestAvd.avd\n");
  await expect(
    createAndroidTargetLease(redirected).acquire(new AbortController().signal),
  ).rejects.toMatchObject({
    code: "ANDROID_TARGET_INVALID",
  });
  const unreadable = options();
  unreadable.filesystem.readFile.mockRejectedValue(new Error("read denied"));
  await expect(
    createAndroidTargetLease(unreadable).acquire(new AbortController().signal),
  ).rejects.toMatchObject({ code: "ANDROID_TARGET_INVALID" });
  const missingConfig = options();
  missingConfig.filesystem.realpath.mockImplementation(async (value: string) =>
    value.endsWith("config.ini") ? null : value,
  );
  await expect(
    createAndroidTargetLease(missingConfig).acquire(new AbortController().signal),
  ).rejects.toMatchObject({ code: "ANDROID_TARGET_INVALID" });
});

test("release aborts an in-flight acquire and waits for its cleanup", async () => {
  const fixture = options();
  fixture.run.mockImplementation(async (_executable, args) => {
    if (args[0] === "devices")
      return { exitCode: 0, stdout: "List of devices attached\n", stderr: "" };
    if (args.includes("wait-for-device")) return { exitCode: 0, stdout: "", stderr: "" };
    if (args.includes("emu")) return { exitCode: 0, stdout: "AmbleTestAvd\n", stderr: "" };
    return { exitCode: 0, stdout: "0\n", stderr: "" };
  });
  const target = createAndroidTargetLease({ ...fixture, pollIntervalMs: 50 });
  const acquiring = target.acquire(new AbortController().signal);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await target.release();
  await expect(acquiring).rejects.toMatchObject({ code: "ANDROID_TARGET_CANCELLED" });
  expect(fixture.stop).toHaveBeenCalledTimes(1);
});

test("keeps a failed release retryable", async () => {
  const fixture = options();
  fixture.stop.mockRejectedValueOnce(new Error("cleanup unavailable"));
  const target = createAndroidTargetLease(fixture);
  await target.acquire(new AbortController().signal);
  await expect(target.release()).rejects.toMatchObject({ code: "ANDROID_TARGET_CLEANUP_FAILED" });
  await target.release();
  expect(fixture.stop).toHaveBeenCalledTimes(2);
});

test("waits for the owned serial to disappear before completing release", async () => {
  const fixture = options();
  let devicePolls = 0;
  fixture.run.mockImplementation(async (_executable, args) => {
    if (args[0] === "devices") {
      devicePolls += 1;
      const stdout =
        devicePolls === 2
          ? "List of devices attached\nemulator-5580\tdevice\n"
          : "List of devices attached\n";
      return { exitCode: 0, stdout, stderr: "" };
    }
    if (args.includes("wait-for-device")) return { exitCode: 0, stdout: "", stderr: "" };
    if (args.includes("getprop")) return { exitCode: 0, stdout: "1\n", stderr: "" };
    if (args.includes("emu") && args.includes("kill"))
      return { exitCode: 0, stdout: "OK\n", stderr: "" };
    return { exitCode: 0, stdout: "AmbleTestAvd\n", stderr: "" };
  });
  const target = createAndroidTargetLease({
    ...fixture,
    pollIntervalMs: 1,
  });
  await target.acquire(new AbortController().signal);
  await expect(target.release()).resolves.toBeUndefined();
  expect(devicePolls).toBe(3);
});

test("retains cleanup retry state when the owned serial never disappears", async () => {
  const fixture = options();
  let devicePolls = 0;
  fixture.run.mockImplementation(async (_executable, args) => {
    if (args[0] === "devices") {
      devicePolls += 1;
      return {
        exitCode: 0,
        stdout:
          devicePolls === 1
            ? "List of devices attached\n"
            : "List of devices attached\nemulator-5580\tdevice\n",
        stderr: "",
      };
    }
    if (args.includes("wait-for-device")) return { exitCode: 0, stdout: "", stderr: "" };
    if (args.includes("getprop")) return { exitCode: 0, stdout: "1\n", stderr: "" };
    if (args.includes("emu") && args.includes("kill"))
      return { exitCode: 0, stdout: "OK\n", stderr: "" };
    return { exitCode: 0, stdout: "AmbleTestAvd\n", stderr: "" };
  });
  const target = createAndroidTargetLease({
    ...fixture,
    pollIntervalMs: 1,
    releaseSerialTimeoutMs: 25,
  });
  await target.acquire(new AbortController().signal);
  await expect(target.release()).rejects.toMatchObject({ code: "ANDROID_TARGET_CLEANUP_FAILED" });
  const afterFailure = devicePolls;
  fixture.run.mockImplementation(async (_executable, args) => {
    if (args[0] === "devices")
      return { exitCode: 0, stdout: "List of devices attached\n", stderr: "" };
    if (args.includes("emu") && args.includes("avd") && args.includes("name"))
      return { exitCode: 0, stdout: "AmbleTestAvd\n", stderr: "" };
    return { exitCode: 0, stdout: "", stderr: "" };
  });
  await expect(target.release()).resolves.toBeUndefined();
  expect(devicePolls).toBeGreaterThanOrEqual(afterFailure);
});
