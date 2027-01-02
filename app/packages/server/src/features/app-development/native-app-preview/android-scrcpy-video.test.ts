import { expect, test, vi } from "vitest";
import type { ScrcpyMediaStreamPacket } from "@yume-chan/scrcpy";
import { androidScrcpyVideoOptions, startAndroidScrcpyVideo } from "./android-scrcpy-video.js";
import type { AndroidVideoAccessUnit } from "./android-video-access-units.js";
import { createNativeInteractionSession } from "./interaction.js";

// Parameter sets of a 1080x2400 and a 1280x576 High-profile stream.
vi.mock("@yume-chan/scrcpy", () => ({
  h264ParseConfiguration: (data: Uint8Array) => ({
    profileIndex: 0x64,
    constraintSet: 0,
    levelIndex: 0x2a,
    croppedWidth: data[5] === 1 ? 1280 : 1080,
    croppedHeight: data[5] === 1 ? 576 : 2400,
  }),
}));

const config = (turned = 0): ScrcpyMediaStreamPacket => ({
  type: "configuration",
  data: new Uint8Array([0, 0, 0, 1, 0x67, turned]),
});
const picture = (keyframe: boolean, id: number): ScrcpyMediaStreamPacket => ({
  type: "data",
  keyframe,
  data: new Uint8Array([0, 0, 0, 1, keyframe ? 0x65 : 0x41, id]),
});
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

async function rig(deliver?: (unit: AndroidVideoAccessUnit) => Promise<void>) {
  const lease = new AbortController();
  const authorize = vi.fn(() => true);
  const session = createNativeInteractionSession({
    projectId: "p",
    workspaceId: "w",
    targetId: "t",
    deviceId: "d",
    sessionId: "s",
    grantId: "g",
    grant: "view",
    leaseSignal: lease.signal,
    authorization: { authorize },
  });
  let stream!: ReadableStreamDefaultController<ScrcpyMediaStreamPacket>;
  const packets = new ReadableStream<ScrcpyMediaStreamPacket>({
    start(value) {
      stream = value;
    },
  });
  const resetVideo = vi.fn(async () => {});
  const close = vi.fn(async () => {});
  const units: AndroidVideoAccessUnit[] = [];
  const verifyOwnedTarget = vi.fn(async () => true);
  const source = await startAndroidScrcpyVideo({
    target: { serial: "emulator-5554", verifyOwnedTarget },
    session,
    viewport: { width: 1080, height: 2400 },
    open: async () => ({ packets, resetVideo, close }),
    deliver: async (unit) => {
      units.push(unit);
      await deliver?.(unit);
    },
  });
  const send = async (...values: ScrcpyMediaStreamPacket[]) => {
    for (const value of values) stream.enqueue(value);
    await tick();
  };
  return { session, authorize, verifyOwnedTarget, source, send, stream, units, resetVideo, close };
}

test("key pictures carry their parameter sets and a turned screen starts a new configuration", async () => {
  const f = await rig();
  await f.send(picture(true, 0), config(), picture(false, 1), picture(true, 2), picture(false, 3));
  await f.send(config(1), picture(true, 4));
  expect(f.units.map((unit) => [unit.width, unit.height, unit.keyframe])).toEqual([
    [1080, 2400, true],
    [1080, 2400, false],
    [1280, 576, true],
  ]);
  expect([...f.units[0]!.bytes]).toEqual([0, 0, 0, 1, 0x67, 0, 0, 0, 0, 1, 0x65, 2]);
  expect(f.units[0]!.codec).toBe("avc1.64002a");
  expect(f.units.map((unit) => unit.discontinuity)).toEqual([true, false, true]);
  expect(f.units.map((unit) => unit.configurationGeneration)).toEqual([1, 1, 2]);
  expect(f.units.map((unit) => unit.sequence)).toEqual([0, 1, 2]);
  expect(f.units[1]!.timestampUs).toBeGreaterThan(f.units[0]!.timestampUs);
  expect(f.resetVideo).not.toHaveBeenCalled();
  f.source.stop();
  await f.source.done;
  expect(f.close).toHaveBeenCalledTimes(1);
  expect(f.session.signal.aborted).toBe(false);
});

test("a slow viewer loses the waiting pictures and resumes at a requested key picture", async () => {
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const f = await rig(() => blocked);
  await f.send(config(), picture(true, 0));
  await f.send(...Array.from({ length: 40 }, (_, id) => picture(false, id + 1)));
  expect(f.units).toHaveLength(1);
  // Not asked while the viewer is still busy.
  expect(f.resetVideo).not.toHaveBeenCalled();
  release();
  await tick();
  expect(f.resetVideo).toHaveBeenCalledTimes(1);
  await f.send(picture(false, 50), config(), picture(true, 51));
  expect(f.units.map((unit) => unit.bytes.at(-1))).toEqual([0, 51]);
  expect(f.units[1]!.discontinuity).toBe(true);
  f.source.stop();
  await f.source.done;
});

test("a still screen is not a failure; a lost stream fails the video and keeps the session", async () => {
  const f = await rig();
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(f.units).toHaveLength(0);
  const result = expect(f.source.done).rejects.toThrow("NATIVE_COMMAND_FAILED");
  f.stream.close();
  await result;
  expect(f.close).toHaveBeenCalledTimes(1);
  expect(f.session.signal.aborted).toBe(false);
});

test("revocation or losing the emulator stops the video and the session", async () => {
  for (const revoke of ["grant", "emulator"] as const) {
    const f = await rig();
    const result = expect(f.source.done).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    if (revoke === "grant") f.authorize.mockReturnValue(false);
    else f.verifyOwnedTarget.mockResolvedValue(false);
    await result;
    expect(f.close).toHaveBeenCalledTimes(1);
    expect(f.session.signal.aborted).toBe(true);
  }
});

test("encoder settings stay inside the route's limits", () => {
  const screen = { width: 1080, height: 2400 };
  expect(androidScrcpyVideoOptions(screen)).toEqual({
    bitRate: 4_000_000,
    maxFps: 60,
    maxSize: 0,
  });
  expect(
    androidScrcpyVideoOptions(screen, {
      maxBitrate: 1_000_000,
      maxFps: 24,
      maxDimension: 1280,
    }),
  ).toEqual({ bitRate: 1_000_000, maxFps: 24, maxSize: 1280 });
  // At 240 the rounded width would distort the picture; a slightly smaller size does not.
  const small = androidScrcpyVideoOptions(screen, {
    maxBitrate: 50_000_000,
    maxFps: 120,
    maxDimension: 240,
  });
  expect(small).toMatchObject({ bitRate: 8_000_000, maxFps: 60 });
  expect(small.maxSize).toBeLessThan(240);
});
