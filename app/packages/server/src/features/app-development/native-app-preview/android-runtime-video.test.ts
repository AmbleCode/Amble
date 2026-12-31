import path from "node:path";
import { expect, test, vi } from "vitest";
vi.mock("./android-adapter.js", () => ({
  createAndroidPreviewAdapter: () => ({
    start: async () => {},
    stop: vi.fn(),
    snapshot: () => ({}),
  }),
}));
vi.mock("./android-target.js", () => ({
  createAndroidTargetLease: () => ({
    serial: "emulator-5580",
    verifyOwnedTarget: vi.fn(async () => true),
    acquire: async () => {},
    release: vi.fn(),
  }),
}));
vi.mock("./command.js", () => ({
  runNativeCommand: vi.fn(),
  runNativeBinaryCommand: vi.fn(async () => {
    const stdout = Buffer.alloc(33);
    stdout.set([137, 80, 78, 71, 13, 10, 26, 10]);
    stdout.writeUInt32BE(13, 8);
    stdout.write("IHDR", 12);
    stdout.writeUInt32BE(640, 16);
    stdout.writeUInt32BE(360, 20);
    return { exitCode: 0, stdout };
  }),
}));
vi.mock("./android-scrcpy-video.js", () => ({ startAndroidScrcpyVideo: vi.fn() }));
vi.mock("./android-scrcpy.js", () => ({
  androidAdbServerPort: () => 5037,
  openAndroidScrcpyControl: vi.fn(),
  openAndroidScrcpyVideo: vi.fn(async () => ({})),
}));
import { startAndroidScrcpyVideo } from "./android-scrcpy-video.js";
import { openAndroidScrcpyVideo } from "./android-scrcpy.js";
import { launchSystemAndroidPreview } from "./android-runtime.js";
import { createNativeInteractionSession } from "./interaction.js";

test("runtime starts only the resolved exact Android target and waits for recorder teardown", async () => {
  let finish!: () => void;
  const done = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const stop = vi.fn();
  vi.mocked(startAndroidScrcpyVideo).mockResolvedValue({ stop, done });
  const runtime = await launchSystemAndroidPreview({
    projectRoot: "C:/project",
    projectPath: "C:/project",
    modulePath: "C:/project/app",
    variant: "debug",
    sdkRoot: "C:/sdk",
    buildToolsVersion: "36.0.0",
    avdHome: "C:/avd",
    avdName: "Amble",
    emulatorPort: 5580,
    env: { TEST_ENV: "bound" },
    signal: new AbortController().signal,
    authorize: () => true,
  });
  const session = createNativeInteractionSession({
    projectId: "p",
    workspaceId: "w",
    targetId: "t",
    deviceId: "d",
    sessionId: "n",
    grantId: "g",
    grant: "view",
    leaseSignal: runtime.leaseSignal,
    authorization: { authorize: () => true },
  });
  const media = new AbortController();
  const quality = { maxBitrate: 1_000_000, maxFps: 30, maxDimension: 640 };
  const source = await runtime.startEncodedVideo({
    session,
    signal: media.signal,
    quality,
    deliver: async () => {},
  });
  const request = vi.mocked(startAndroidScrcpyVideo).mock.calls[0]![0];
  expect(request.session).toBe(session);
  expect(request.target.serial).toBe("emulator-5580");
  expect(request.quality).toBe(quality);
  const video = { bitRate: 1_000_000, maxFps: 30, maxSize: 0 };
  await request.open(video, new AbortController().signal);
  expect(vi.mocked(openAndroidScrcpyVideo).mock.calls[0]![0]).toMatchObject({
    serial: "emulator-5580",
    adbServerPort: 5037,
    directory: path.join("C:/avd", "amble-scrcpy"),
    video,
  });
  expect(request.viewport).toEqual({ width: 640, height: 360 });
  await expect(
    runtime.startEncodedVideo({ session, signal: media.signal, deliver: async () => {} }),
  ).rejects.toThrow("NATIVE_PREVIEW_BUSY");
  let hostStopped = false;
  const stopping = runtime.stop().then(() => {
    hostStopped = true;
    return undefined;
  });
  await Promise.resolve();
  expect(stop).toHaveBeenCalled();
  expect(hostStopped).toBe(false);
  finish();
  await stopping;
  await source.done;
  expect(runtime.leaseSignal.aborted).toBe(true);
  expect(await request.target.verifyOwnedTarget(new AbortController().signal)).toBe(false);
});
