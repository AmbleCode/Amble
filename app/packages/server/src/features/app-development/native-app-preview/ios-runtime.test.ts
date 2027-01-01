import { expect, test, vi } from "vitest";
import path from "node:path";
import { createNativeInteractionSession } from "./interaction.js";
import {
  launchSystemIosPreview,
  offersLiveVideo,
  usesLiveTouch,
  type SystemIosPreviewSelection,
} from "./ios-runtime.js";

const simulatorId = "12345678-1234-4123-8123-123456789abc";
const png = (() => {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  new DataView(bytes.buffer).setUint32(8, 13);
  bytes.set([73, 72, 68, 82], 12);
  new DataView(bytes.buffer).setUint32(16, 320);
  new DataView(bytes.buffer).setUint32(20, 240);
  return bytes;
})();

function dependencies() {
  const projectRoot = process.cwd();
  const artifactRoot = path.dirname(projectRoot);
  const log: string[] = [];
  const lease = {
    simulatorId,
    install: vi.fn(async () => ({ exitCode: 0, stdout: "", stderr: "" })),
    launch: vi.fn(async () => ({ exitCode: 0, stdout: "", stderr: "" })),
    terminate: vi.fn(async () => ({ exitCode: 0, stdout: "", stderr: "" })),
    release: vi.fn(async () => undefined),
  };
  const target = {
    verifyOwnedTarget: vi.fn(async () => true),
    simulatorId,
    owner: { acquire: vi.fn(async () => lease) },
    dispose: vi.fn(async () => undefined),
  };
  const processOwner = {
    run: vi.fn(async (_executable: string, args: readonly string[]) => {
      log.push(args.join(" "));
      return {
        exitCode: 0,
        stdout: args.includes("-showBuildSettings")
          ? JSON.stringify([
              {
                buildSettings: {
                  TARGET_BUILD_DIR: artifactRoot,
                  FULL_PRODUCT_NAME: "Demo.app",
                  PRODUCT_BUNDLE_IDENTIFIER: "com.example.demo",
                  PRODUCT_TYPE: "com.apple.product-type.application",
                },
              },
            ])
          : args.includes("WKWatchOnly")
            ? // The watch launch reads the built Info.plist; this fixture stands for a watch-only app.
              "true"
            : "",
        stderr: "",
      };
    }),
    start: vi.fn(async () => ({
      wait: async () => ({ exitCode: 0, stdout: "", stderr: "" }),
      terminate: async () => undefined,
    })),
  };
  const screenshot = vi.fn(async () => ({ exitCode: 0, bytes: png }));
  const bridge = { sendInput: vi.fn(async () => undefined), stop: vi.fn(async () => undefined) };
  const pathGateway = {
    validateSourceTarget: vi.fn(async () => undefined),
    validateArtifactRoot: vi.fn(async () => undefined),
    resolveArtifactLocation: vi.fn(async (_root: string, app: string) => app),
    validateArtifact: vi.fn(async () => undefined),
  };
  const base: SystemIosPreviewSelection = {
    projectRoot,
    target: {
      platform: "ios",
      kind: "ios-xcode-workspace",
      projectPath: "ios/Demo.xcworkspace",
      displayName: "Demo",
    },
    scheme: "Demo",
    runtime: "com.apple.CoreSimulator.SimRuntime.iOS-18-0",
    deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-16",
    artifactRoot,
    scratchRoot: artifactRoot,
    env: { PATH: "/usr/bin" },
    signal: new AbortController().signal,
    authorize: () => true,
    processOwner,
    pathGateway,
    inputBridge: { start: vi.fn(async () => bridge) },
    targetFactory: vi.fn(async () => target) as never,
    captureOperationsFactory: vi.fn(async () => ({ screenshot })) as never,
    platform: "darwin",
  };
  return { base, target, lease, processOwner, screenshot, bridge, pathGateway };
}

test("prepares the input helper for a watch and keeps its picture if that fails", async () => {
  const f = dependencies();
  f.base.simulatorPlatform = "watchos";
  f.base.companion = {
    runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
    deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
  };
  f.base.watchTargetFactory = vi.fn(async () => f.target);
  f.base.inputBridge.prepare = vi.fn(async () => {
    throw new Error("IOS_XCTEST_BUILD_FAILED");
  });
  const original = f.processOwner.run.getMockImplementation()!;
  f.processOwner.run.mockImplementation(async (executable, args) => {
    const result = await original(executable, args);
    if (args.includes("-showBuildSettings")) {
      const settings = JSON.parse(result.stdout);
      settings[0].buildSettings.PLATFORM_NAME = "watchsimulator";
      result.stdout = JSON.stringify(settings);
    }
    return result;
  });
  const runtime = await launchSystemIosPreview(f.base);
  expect(runtime.viewOnly).toBeUndefined();
  expect(f.base.inputBridge.prepare).toHaveBeenCalledWith(
    expect.objectContaining({ platform: "watchos" }),
  );
  await runtime.stop();
  expect(f.target.dispose).toHaveBeenCalled();
});

test("fails closed on a non-Mac host before target creation", async () => {
  const f = dependencies();
  f.base.platform = "win32";
  await expect(launchSystemIosPreview(f.base)).rejects.toThrow("NATIVE_IOS_UNSUPPORTED_HOST");
  expect(f.base.targetFactory).not.toHaveBeenCalled();
});

test("rechecks cancellation after target creation before acquiring its lease", async () => {
  const f = dependencies();
  const controller = new AbortController();
  let resolveTarget!: (value: typeof f.target) => void;
  f.base.signal = controller.signal;
  f.base.targetFactory = vi.fn(
    () =>
      new Promise<typeof f.target>((resolve) => {
        resolveTarget = resolve;
      }),
  ) as never;
  const pending = launchSystemIosPreview(f.base);
  controller.abort();
  resolveTarget(f.target);
  await expect(pending).rejects.toThrow("NATIVE_TARGET_DENIED");
  expect(f.target.owner.acquire).not.toHaveBeenCalled();
});

test("prepares input before publication and disposes it before deleting the simulator", async () => {
  const f = dependencies();
  const order: string[] = [];
  f.base.inputBridge.prepare = vi.fn(async (input) => {
    expect(input.simulatorId).toBe(simulatorId);
    expect(input.bundleId).toBe("com.example.demo");
    order.push("prepared");
    return {
      stop: async () => {
        order.push("input stopped");
      },
    };
  });
  f.target.dispose.mockImplementation(async () => {
    order.push("target deleted");
  });
  const runtime = await launchSystemIosPreview(f.base);
  expect(order).toEqual(["prepared"]);
  await runtime.stop();
  expect(order).toEqual(["prepared", "input stopped", "target deleted"]);
});

test("launches against the exact leased simulator and exposes bounded capture/input", async () => {
  const f = dependencies();
  f.base.timeoutMs = 30 * 60_000;
  const runtime = await launchSystemIosPreview(f.base);
  expect(runtime.viewport).toEqual({ width: 320, height: 240 });
  expect(f.target.owner.acquire).toHaveBeenCalledWith(simulatorId, expect.anything());
  const leaseSignal = runtime.leaseSignal;
  const session = createNativeInteractionSession({
    projectId: "project",
    workspaceId: "workspace",
    targetId: "target",
    deviceId: "device",
    sessionId: "session",
    grantId: "grant",
    grant: "control",
    leaseSignal,
    authorization: { authorize: () => true },
  });
  const frame = await runtime.capture({
    session,
    request: {
      sessionId: "session",
      grantId: "grant",
      generation: 1,
      sequence: 0,
      width: 320,
      height: 240,
    },
  });
  expect(frame.codec).toBe("png");
  expect(f.screenshot).toHaveBeenLastCalledWith(
    simulatorId,
    expect.objectContaining({ timeoutMs: 10_000 }),
  );
  await runtime.input?.({
    session,
    envelope: {
      sessionId: "session",
      grantId: "grant",
      generation: 1,
      sequence: 0,
      input: { kind: "orientation", value: "portrait" },
    },
  });
  expect(f.bridge.sendInput).toHaveBeenCalledOnce();
  await runtime.stop();
  expect(f.target.dispose).toHaveBeenCalledOnce();
});

test("waits for target and adapter cleanup when stopping fails", async () => {
  const f = dependencies();
  f.lease.release.mockRejectedValueOnce(new Error("release failed"));
  const runtime = await launchSystemIosPreview(f.base);
  await expect(runtime.stop()).rejects.toThrow("NATIVE_IOS_CLEANUP_FAILED");
  expect(f.target.dispose).toHaveBeenCalledOnce();
});

test("stops and forgets a session input bridge when the session is revoked", async () => {
  const f = dependencies();
  const runtime = await launchSystemIosPreview(f.base);
  const session = createNativeInteractionSession({
    projectId: "project",
    workspaceId: "workspace",
    targetId: "target",
    deviceId: "device",
    sessionId: "session-revoked",
    grantId: "grant",
    grant: "control",
    leaseSignal: runtime.leaseSignal,
    authorization: { authorize: () => true },
  });
  await runtime.input?.({
    session,
    envelope: {
      sessionId: "session-revoked",
      grantId: "grant",
      generation: 1,
      sequence: 0,
      input: { kind: "orientation", value: "portrait" },
    },
  });
  session.stop();
  await vi.waitFor(() => expect(f.bridge.stop).toHaveBeenCalledOnce());
  await runtime.stop();
});

test("retains a revoked bridge whose cleanup failed so runtime stop can retry", async () => {
  const f = dependencies();
  const runtime = await launchSystemIosPreview(f.base);
  const session = createNativeInteractionSession({
    projectId: "project",
    workspaceId: "workspace",
    targetId: "target",
    deviceId: "device",
    sessionId: "session-retry",
    grantId: "grant",
    grant: "control",
    leaseSignal: runtime.leaseSignal,
    authorization: { authorize: () => true },
  });
  await runtime.input({
    session,
    envelope: {
      sessionId: "session-retry",
      grantId: "grant",
      generation: 1,
      sequence: 0,
      input: { kind: "text", text: "example" },
    },
  });
  f.bridge.stop.mockRejectedValueOnce(new Error("cleanup pending"));
  session.stop();
  await vi.waitFor(() => expect(f.bridge.stop).toHaveBeenCalledTimes(1));
  await runtime.stop();
  expect(f.bridge.stop).toHaveBeenCalledTimes(2);
});

test("re-prepares the input helper for a same-app reconnect without relaunching", async () => {
  const f = dependencies();
  let prepared = false;
  let preparations = 0;
  f.base.inputBridge.isPrepared = vi.fn(() => prepared);
  f.base.inputBridge.prepare = vi.fn(async () => {
    preparations++;
    prepared = true;
    return {
      stop: async () => {
        prepared = false;
      },
    };
  });
  const runtime = await launchSystemIosPreview(f.base);
  expect(preparations).toBe(1);
  // A previous viewer with a pending action terminated its helper on disconnect.
  prepared = false;
  const session = createNativeInteractionSession({
    projectId: "project",
    workspaceId: "workspace",
    targetId: "target",
    deviceId: "device",
    sessionId: "session-reconnect",
    grantId: "grant",
    grant: "control",
    leaseSignal: runtime.leaseSignal,
    authorization: { authorize: () => true },
  });
  await runtime.input?.({
    session,
    envelope: {
      sessionId: "session-reconnect",
      grantId: "grant",
      generation: 1,
      sequence: 0,
      input: { kind: "text", text: "after reconnect" },
    },
  });
  expect(preparations).toBe(2);
  expect(f.bridge.sendInput).toHaveBeenCalledOnce();
  expect(f.target.owner.acquire).toHaveBeenCalledOnce();
  await runtime.stop();
});

test("a viewer opened after a rotation is told the rotated screen", async () => {
  const f = dependencies();
  const runtime = await launchSystemIosPreview(f.base);
  const rotate = (value: string) =>
    runtime.input({
      session: { signal: new AbortController().signal, assertAuthorized: () => {} } as never,
      envelope: { input: { kind: "orientation", value } },
    });
  await rotate("portrait");
  expect({ ...runtime }.viewport).toEqual({ width: 240, height: 320 });
  await rotate("landscape");
  expect({ ...runtime }.viewport).toEqual({ width: 320, height: 240 });
  await runtime.stop();
});

test("live video covers every Apple screen but the two of iPhone Duo", () => {
  const type = (name: string) => `com.apple.CoreSimulator.SimDeviceType.${name}`;
  for (const name of ["iPhone-17", "iPad-A16", "Apple-Watch-Series-10-46mm"])
    expect(offersLiveVideo({ deviceType: type(name), carPlay: false })).toBe(true);
  expect(offersLiveVideo({ deviceType: type("iPhone-Duo"), carPlay: false })).toBe(false);
  expect(offersLiveVideo({ deviceType: type("iPhone-Duo"), carPlay: true })).toBe(true);
});

test("the single-target live-touch helper is kept off iPhone Duo, watches and car screens", () => {
  const type = (name: string) => `com.apple.CoreSimulator.SimDeviceType.${name}`;
  expect(usesLiveTouch({ deviceType: type("iPad-A16"), watch: false })).toBe(true);
  expect(usesLiveTouch({ deviceType: type("iPhone-17"), watch: false })).toBe(true);
  expect(usesLiveTouch({ deviceType: type("iPhone-Duo"), watch: false })).toBe(false);
  expect(usesLiveTouch({ deviceType: type("Apple-Watch-Series-10-42mm"), watch: true })).toBe(
    false,
  );
  expect(usesLiveTouch({ deviceType: type("iPhone-17"), watch: false, carPlay: {} })).toBe(false);
});

test("ends a preview once its simulator is reported shut down twice in a row", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  try {
    const f = dependencies();
    const isShutDown = vi.fn(async () => true);
    isShutDown.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    Object.assign(f.target, { isShutDown });
    const runtime = await launchSystemIosPreview(f.base);
    // Shut down, then booted again: the count starts over.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(runtime.leaseSignal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(runtime.leaseSignal.aborted).toBe(true);
    await runtime.stop();
    expect(f.target.dispose).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(isShutDown).toHaveBeenCalledTimes(4);
  } finally {
    vi.useRealTimers();
  }
});

test("after a Duo unfolds, the helper's picture of the dark cover is not used", async () => {
  const f = dependencies();
  f.base.deviceType = "com.apple.CoreSimulator.SimDeviceType.iPhone-Duo";
  // The fixture picture is small, so it reads as the folded screen.
  const frames = vi.fn(async () => png);
  f.base.inputBridge.prepare = vi.fn(async () => ({ stop: async () => {}, frames }));
  const runtime = await launchSystemIosPreview(f.base);
  const session = createNativeInteractionSession({
    projectId: "project",
    workspaceId: "workspace",
    targetId: "target",
    deviceId: "device",
    sessionId: "session",
    grantId: "grant",
    grant: "control",
    leaseSignal: runtime.leaseSignal,
    authorization: { authorize: () => true },
  });
  const binding = { sessionId: "session", grantId: "grant", generation: 1 };
  const picture = (sequence: number) =>
    runtime.capture({ session, request: { ...binding, sequence, width: 320, height: 240 } });
  const taken = f.screenshot.mock.calls.length;
  await picture(0);
  expect(f.screenshot).toHaveBeenCalledTimes(taken);
  await runtime.input?.({
    session,
    envelope: { ...binding, sequence: 0, input: { kind: "fold", value: "open" } },
  });
  expect(f.base.inputBridge.start).toHaveBeenCalledWith(
    expect.objectContaining({ foldable: true }),
  );
  await picture(1);
  expect(f.screenshot).toHaveBeenCalledTimes(taken + 1);
  await runtime.stop();
});
