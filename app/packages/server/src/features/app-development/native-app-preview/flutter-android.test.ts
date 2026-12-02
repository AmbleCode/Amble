import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { acquireFlutterAndroidDevice } from "./flutter-android.js";
import {
  createFlutterFixture,
  removeFlutterFixture,
  flutterFixtureFile,
  flutterFixturePng,
} from "./flutter-test-fixture.js";

const f = vi.hoisted(() => ({
  acquire: vi.fn(),
  release: vi.fn(),
  verify: vi.fn(),
  provision: vi.fn(),
  run: vi.fn(),
  binary: vi.fn(),
}));
vi.mock("./android-provision.js", () => ({
  provisionManagedAndroidAvd: (...args: unknown[]) => f.provision(...args),
}));
vi.mock("./android-target.js", () => ({
  createAndroidTargetLease: () => ({
    serial: "emulator-5600",
    acquire: f.acquire,
    release: f.release,
    verifyOwnedTarget: f.verify,
  }),
}));
vi.mock("./command.js", () => ({
  runNativeCommand: (...args: unknown[]) => f.run(...args),
  runNativeBinaryCommand: (...args: unknown[]) => f.binary(...args),
}));
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeFlutterFixture(root);
  vi.clearAllMocks();
});
async function fixture() {
  const root = await createFlutterFixture();
  roots.push(root);
  const sdk = path.join(root, "sdk"),
    java = path.join(root, "java");
  const suffix = process.platform === "win32" ? ".exe" : "";
  for (const relative of [
    `platform-tools/adb${suffix}`,
    "build-tools/35.0.0/marker",
    "cmdline-tools/latest/marker",
  ])
    await flutterFixtureFile(sdk, relative, "");
  for (const relative of [`bin/java${suffix}`, `bin/javac${suffix}`])
    await flutterFixtureFile(java, relative, "");
  await flutterFixtureFile(root, "project/build/app/outputs/flutter-apk/app-debug.apk", "apk");
  await flutterFixtureFile(root, "avd/marker", "");
  f.provision.mockResolvedValue({ avdHome: path.join(root, "avd"), avdName: "owned" });
  f.acquire.mockResolvedValue(undefined);
  f.release.mockResolvedValue(undefined);
  f.verify.mockResolvedValue(true);
  f.run.mockImplementation(async (_command: string, args: string[]) => ({
    exitCode: 0,
    stdout:
      args[0] === "dump"
        ? "package: name='dev.example.sample' versionCode='1'"
        : "package:/data/app/sample/base.apk\n",
    stderr: "",
  }));
  f.binary.mockResolvedValue({
    exitCode: 0,
    stdout: flutterFixturePng(),
    stderr: new Uint8Array(),
  });
  return {
    root: path.join(root, "project"),
    managedRoot: path.join(root, "managed"),
    workspaceId: "work",
    environment: { ANDROID_HOME: sdk, JAVA_HOME: java },
    signal: new AbortController().signal,
    authorize: () => true,
  };
}
test("reuses owned Android target and actual APK identity without invoking Gradle", async () => {
  const input = await fixture();
  const device = await acquireFlutterAndroidDevice(input);
  expect(device.deviceId).toBe("emulator-5600");
  const app = await device.bindApplication();
  expect(app.applicationId).toBe("dev.example.sample");
  expect(app.view.viewport).toEqual({ width: 320, height: 640 });
  expect(
    f.run.mock.calls.every(([, args]) => !args.some((arg: string) => arg.includes("assemble"))),
  ).toBe(true);
  expect(
    f.run.mock.calls.some(
      ([, args]) => args.includes("emulator-5600") && args.includes("dev.example.sample"),
    ),
  ).toBe(true);
  await device.stop();
  await device.stop();
  expect(f.release).toHaveBeenCalledOnce();
});
test("unverified target and failed boot clean only the owned lease", async () => {
  const input = await fixture();
  f.acquire.mockRejectedValueOnce(new Error("boot failed"));
  await expect(acquireFlutterAndroidDevice(input)).rejects.toThrow();
  expect(f.release).toHaveBeenCalledOnce();
});
