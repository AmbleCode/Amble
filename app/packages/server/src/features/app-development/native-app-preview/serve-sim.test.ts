import { expect, test, vi } from "vitest";
import { createServeSim, resolveServeSim, type ServeSimAddon } from "./serve-sim.js";
import type { IosTargetInputBridgeFactory } from "./ios-runtime.js";
import type { NativeInteractionSession } from "./interaction.js";
import type { UiOrientation } from "./simulator-control.js";

function chunk(tag: number, payload: Buffer): Uint8Array {
  const head = Buffer.alloc(5);
  head.writeUInt32BE(payload.length + 1, 0);
  head[4] = tag;
  return Buffer.concat([head, payload]);
}
const description = chunk(
  1,
  Buffer.concat([Buffer.from([1, 0x42, 0xc0, 0x1f, 0xff, 0xe1, 0, 2, 0x67, 0x42, 1, 0, 1, 0x68])]),
);
const key = chunk(2, Buffer.from([0, 0, 0, 2, 0x65, 1]));

function addon() {
  const frames: Array<(d: Uint8Array, w: number, h: number, f: number) => unknown> = [];
  const touches: unknown[][] = [];
  const capture = {
    start: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    setPreferredScreenSize: vi.fn(async () => {}),
    subscribe: vi.fn(async (_codec: number, cb: (typeof frames)[number]) => {
      frames.push(cb);
      return vi.fn();
    }),
  };
  const helpers: string[] = [];
  const hid = {
    touch: vi.fn(async (...args: unknown[]) => {
      touches.push(args);
      return true;
    }),
    button: vi.fn(async () => true),
    digitalCrown: vi.fn(async () => {}),
    buttonHid: vi.fn(async () => true),
    orientation: vi.fn(async () => true),
    pose: vi.fn(async () => true),
    close: vi.fn(async () => {}),
  };
  const loaded = {
    SimCapture: function () {
      return capture;
    },
    SimHID: function (_udid: string, helper: string) {
      helpers.push(helper);
      return hid;
    },
  } as unknown as ServeSimAddon;
  return { loaded, capture, hid, helpers, frames, touches };
}

test("the addon is only named on Apple Silicon macOS with an absolute directory", () => {
  const env = { LYRE_SERVE_SIM_DIR: "/opt/serve-sim" };
  expect(resolveServeSim(env, "darwin", "arm64")).toBe("/opt/serve-sim/serve-sim-native.node");
  expect(resolveServeSim(env, "win32", "arm64")).toBeUndefined();
  expect(resolveServeSim(env, "darwin", "x64")).toBeUndefined();
  expect(resolveServeSim({ LYRE_SERVE_SIM_DIR: "relative" }, "darwin", "arm64")).toBeUndefined();
  expect(resolveServeSim({}, "darwin", "arm64")).toBeUndefined();
});

test("video is delivered in order and stops cleanly", async () => {
  const fake = addon();
  const sim = createServeSim({ addonPath: "/x", load: () => fake.loaded });
  const delivered: number[] = [];
  const source = await sim.startVideo({
    simulatorId: "SIM",
    screen: "device",
    viewport: { width: 10, height: 20 },
    signal: new AbortController().signal,
    deliver: async (unit) => {
      delivered.push(unit.sequence);
    },
  });
  expect(fake.capture.setPreferredScreenSize).not.toHaveBeenCalled();
  const push = fake.frames[0]!;
  push(description, 10, 20, 1);
  push(key, 10, 20, 2);
  await vi.waitFor(() => expect(delivered).toEqual([0]));
  source.stop();
  await source.done;
  expect(fake.capture.stop).toHaveBeenCalled();
});

test("a CarPlay screen is pinned by its size", async () => {
  const fake = addon();
  const sim = createServeSim({ addonPath: "/x", load: () => fake.loaded });
  const source = await sim.startVideo({
    simulatorId: "SIM",
    screen: "carplay",
    viewport: { width: 720, height: 480 },
    signal: new AbortController().signal,
    deliver: async () => {},
  });
  expect(fake.capture.setPreferredScreenSize).toHaveBeenCalledWith(720, 480);
  source.stop();
  await source.done;
});

test("a frame of another size ends the stream", async () => {
  const fake = addon();
  const sim = createServeSim({ addonPath: "/x", load: () => fake.loaded });
  const source = await sim.startVideo({
    simulatorId: "SIM",
    screen: "device",
    viewport: { width: 10, height: 20 },
    signal: new AbortController().signal,
    deliver: async () => {},
  });
  fake.frames[0]!(description, 30, 10, 1);
  fake.frames[0]!(key, 30, 10, 2);
  await expect(source.done).rejects.toThrow("NATIVE_FRAME_INVALID");
});

test("a turned screen still streams in the panel's own shape", async () => {
  const fake = addon();
  const sim = createServeSim({ addonPath: "/x", load: () => fake.loaded });
  const sizes: string[] = [];
  const source = await sim.startVideo({
    simulatorId: "SIM",
    screen: "device",
    viewport: { width: 20, height: 10 },
    signal: new AbortController().signal,
    deliver: async (unit) => {
      sizes.push(`${unit.width}x${unit.height}`);
    },
  });
  fake.frames[0]!(description, 10, 20, 1);
  fake.frames[0]!(key, 10, 20, 2);
  await vi.waitFor(() => expect(sizes).toEqual(["10x20"]));
  source.stop();
  await source.done;
});

function inputFixture(shadowed = false, turned: UiOrientation = "portrait") {
  const fake = addon();
  const sim = createServeSim({
    addonPath: "/x",
    load: () => fake.loaded,
    inputShadowed: async () => shadowed,
    orientation: async () => turned,
  });
  const fallback = vi.fn(async () => {});
  const base: IosTargetInputBridgeFactory = {
    start: vi.fn(async (target) => ({
      async sendInput(envelope: unknown) {
        target.session.sendInput(envelope);
        await fallback();
      },
      stop: vi.fn(async () => {}),
    })),
  };
  const admitted = new Set<unknown>();
  const session = {
    signal: new AbortController().signal,
    assertAuthorized: () => {},
    sendInput: (envelope: { input: unknown }) => {
      if (admitted.has(envelope)) throw new Error("replayed");
      admitted.add(envelope);
      return envelope.input;
    },
  } as unknown as NativeInteractionSession;
  return { fake, fallback, base, session, factory: sim.withInput(base) };
}
async function start(f: ReturnType<typeof inputFixture>, platform: "ios" | "watchos" = "ios") {
  return f.factory.start({
    platform,
    simulatorId: "SIM",
    projectRoot: "/p",
    bundleId: "b",
    viewport: { width: 100, height: 200 },
    verifyTarget: async () => true,
    signal: new AbortController().signal,
    authorize: () => true,
    session: f.session,
  });
}

test("touches go through serve-sim in normalised coordinates", async () => {
  const f = inputFixture();
  const bridge = await start(f);
  await bridge.sendInput({
    input: { kind: "touch", action: "down", pointerId: 0, x: 50, y: 100 },
  });
  await bridge.sendInput({
    input: { kind: "touch", action: "up", pointerId: 0, x: 50, y: 100 },
  });
  expect(f.fake.touches).toEqual([
    ["begin", 0.5, 0.5, 100, 200, 0],
    ["end", 0.5, 0.5, 100, 200, 0],
  ]);
  expect(f.fallback).not.toHaveBeenCalled();
});

test("home and the crown use serve-sim; text uses the fallback exactly once", async () => {
  const f = inputFixture();
  const bridge = await start(f);
  await bridge.sendInput({ input: { kind: "button", value: "home" } });
  await bridge.sendInput({ input: { kind: "crown", delta: 2 } });
  expect(f.fake.hid.button).toHaveBeenCalledWith("home");
  expect(f.fake.hid.digitalCrown).toHaveBeenCalledWith(240);
  await bridge.sendInput({ input: { kind: "text", text: "hi" } });
  expect(f.fallback).toHaveBeenCalledTimes(1);
});

test("the fallback keeps every session member when it copies the session", async () => {
  const f = inputFixture();
  await start(f);
  const target = vi.mocked(f.base.start).mock.calls[0]![0];
  // The XCTest helper copies the session with a spread before it uses it.
  const copy = { ...target.session };
  expect(typeof copy.assertAuthorized).toBe("function");
  expect(typeof copy.sendInput).toBe("function");
  expect(copy.signal).toBeDefined();
});

test("touches and swipes use the fallback when Device Hub holds the input", async () => {
  const f = inputFixture(true);
  const bridge = await start(f);
  await bridge.sendInput({
    input: { kind: "touch", action: "down", pointerId: 0, x: 50, y: 100 },
  });
  await bridge.sendInput({
    input: { kind: "swipe", x1: 1, y1: 1, x2: 2, y2: 2, durationMs: 100 },
  });
  expect(f.fallback).toHaveBeenCalledTimes(2);
  expect(f.fake.hid.touch).not.toHaveBeenCalled();
});

test("touches on a turned screen are turned onto the panel, with the home edge", async () => {
  const f = inputFixture(false, "landscape_left");
  const bridge = await start(f);
  await bridge.sendInput({ input: { kind: "touch", action: "down", pointerId: 0, x: 25, y: 199 } });
  await bridge.sendInput({ input: { kind: "touch", action: "up", pointerId: 0, x: 25, y: 100 } });
  expect(f.fake.touches).toEqual([
    ["begin", 0.995, 0.75, 200, 100, 4],
    ["end", 0.5, 0.75, 200, 100, 4],
  ]);
});

test("a watch presses its crown and side button, not a home screen", async () => {
  const f = inputFixture();
  const bridge = await start(f, "watchos");
  await bridge.sendInput({ input: { kind: "button", value: "home" } });
  await bridge.sendInput({ input: { kind: "button", value: "action" } });
  expect(f.fake.hid.buttonHid).toHaveBeenCalledWith(0x0c, 0x40, "press");
  expect(f.fake.hid.button).toHaveBeenCalledWith("side_button");
  expect(f.fake.hid.button).not.toHaveBeenCalledWith("home");
});

test("a watch Home that Device Hub blocks fails instead of reporting success", async () => {
  const f = inputFixture(true);
  const bridge = await start(f, "watchos");
  await expect(bridge.sendInput({ input: { kind: "button", value: "home" } })).rejects.toThrow(
    "NATIVE_INPUT_FAILED",
  );
  expect(f.fallback).not.toHaveBeenCalled();
});

test("rotation turns the screen through serve-sim", async () => {
  const f = inputFixture();
  const bridge = await start(f);
  await bridge.sendInput({ input: { kind: "orientation", value: "landscape" } });
  await bridge.sendInput({ input: { kind: "orientation", value: "portrait" } });
  expect(f.fake.hid.orientation.mock.calls).toEqual([[3], [1]]);
  expect(f.fallback).not.toHaveBeenCalled();
});

function duoFixture(options: { helper?: string; turned?: UiOrientation; held?: boolean } = {}) {
  const fake = addon();
  const orientation = vi.fn(async () => options.turned ?? "portrait");
  const goHome = vi.fn(async () => true);
  const sim = createServeSim({
    addonPath: "/x",
    load: () => fake.loaded,
    inputShadowed: async () => options.held ?? false,
    orientation,
    goHome,
    ...(options.helper === "" ? {} : { duoHelper: options.helper ?? "/x/serve-sim-duo-hid" }),
    launchable: async (helper) => `${helper}.copy`,
  });
  const fallback = vi.fn(async () => {});
  const viewport = { width: 1398, height: 2034 };
  const session = {
    signal: new AbortController().signal,
    assertAuthorized: () => {},
    sendInput: (envelope: { input: unknown }) => envelope.input,
  } as unknown as NativeInteractionSession;
  const open = (foldable = true) =>
    sim.withInput({ start: async () => ({ sendInput: fallback, stop: async () => {} }) }).start({
      foldable,
      simulatorId: "SIM",
      projectRoot: "/p",
      bundleId: "b",
      viewport,
      currentViewport: () => viewport,
      verifyTarget: async () => true,
      signal: new AbortController().signal,
      authorize: () => true,
      session,
    });
  const unfold = () => Object.assign(viewport, { width: 2853, height: 2007 });
  return { fake, fallback, goHome, orientation, open, unfold };
}

const tap = (x: number, y: number) => [
  { input: { kind: "touch", action: "down", pointerId: 0, x, y } },
  { input: { kind: "touch", action: "up", pointerId: 0, x, y } },
];

test("a Duo folds through its guest helper, never XCTest, even with Device Hub on", async () => {
  const f = duoFixture({ held: true });
  const bridge = await f.open();
  await bridge.sendInput({ input: { kind: "fold", value: "open" } });
  f.unfold();
  await bridge.sendInput({ input: { kind: "fold", value: "folded" } });
  expect(f.fake.hid.pose.mock.calls).toEqual([
    ["open", 0],
    ["closed", 180],
  ]);
  expect(f.fake.helpers).toEqual(["/x/serve-sim-duo-hid.copy"]);
  expect(f.fallback).not.toHaveBeenCalled();
});

test("Device Hub holding input leaves a Duo its Home and rotation, and XCTest its taps", async () => {
  const f = duoFixture({ held: true });
  const bridge = await f.open();
  await bridge.sendInput({ input: { kind: "button", value: "home" } });
  await bridge.sendInput({ input: { kind: "orientation", value: "landscape" } });
  expect(f.goHome).toHaveBeenCalledWith("SIM", expect.anything());
  expect(f.fake.hid.button).not.toHaveBeenCalled();
  expect(f.fake.hid.orientation).toHaveBeenCalledWith(3);
  expect(f.fallback).not.toHaveBeenCalled();
  for (const envelope of tap(699, 1017)) await bridge.sendInput(envelope);
  expect(f.fake.touches).toEqual([]);
  expect(f.fallback).toHaveBeenCalledTimes(2);
});

test("an open Duo turns the other way round, because its inner panel is mounted sideways", async () => {
  const f = duoFixture();
  const bridge = await f.open();
  f.unfold();
  await bridge.sendInput({ input: { kind: "orientation", value: "portrait" } });
  await bridge.sendInput({ input: { kind: "orientation", value: "landscape" } });
  expect(f.fake.hid.orientation.mock.calls).toEqual([[3], [1]]);
});

test("a Duo's touches name the lit panel and are turned on the inner one", async () => {
  const f = duoFixture({ turned: "portrait" });
  const bridge = await f.open();
  for (const envelope of tap(699, 1017)) await bridge.sendInput(envelope);
  f.unfold();
  // Taken straight after unfolding: the cover's remembered answer must not be reused.
  const x = 2853 / 4;
  for (const envelope of tap(Math.round(x), 2007 / 2)) await bridge.sendInput(envelope);
  expect(f.orientation.mock.calls.map((call) => (call as unknown[])[2])).toEqual([
    "primary",
    "primary-1",
  ]);
  expect(f.fake.touches[0]).toEqual(["begin", 0.5, 0.5, 1398, 2034, 0]);
  const inner = f.fake.touches[2] as [string, number, number, number, number, number];
  // Screen x = 1 - raw y and screen y = raw x, as measured on the unfolded Simulator.
  expect(inner[1]).toBeCloseTo(0.5, 2);
  expect(inner[2]).toBeCloseTo(0.75, 2);
  expect(inner.slice(3)).toEqual([2007, 2853, 0]);
});

test("without the guest helper a Duo cannot fold and turns through XCTest", async () => {
  const f = duoFixture({ helper: "" });
  const bridge = await f.open();
  await expect(bridge.sendInput({ input: { kind: "fold", value: "open" } })).rejects.toThrow(
    "NATIVE_INPUT_FAILED",
  );
  await bridge.sendInput({ input: { kind: "orientation", value: "landscape" } });
  expect(f.fallback).toHaveBeenCalledTimes(1);
  expect(f.fake.hid.pose).not.toHaveBeenCalled();
});

test("another iPhone is never folded and never launches the helper", async () => {
  const f = duoFixture();
  const bridge = await f.open(false);
  await expect(bridge.sendInput({ input: { kind: "fold", value: "open" } })).rejects.toThrow(
    "NATIVE_INPUT_FAILED",
  );
  expect(f.fake.hid.pose).not.toHaveBeenCalled();
});

test("the encoder is held while units wait and released as they are delivered", async () => {
  const fake = addon();
  const sim = createServeSim({ addonPath: "/x", load: () => fake.loaded });
  let deliverOne = () => {};
  const source = await sim.startVideo({
    simulatorId: "SIM",
    screen: "device",
    viewport: { width: 10, height: 20 },
    signal: new AbortController().signal,
    deliver: () => new Promise<void>((resolve) => (deliverOne = resolve)),
  });
  const push = fake.frames[0]!;
  push(description, 10, 20, 1);
  const answers = [1, 2, 3, 4, 5].map(() => push(key, 10, 20, 2));
  const held = answers.find((answer) => answer instanceof Promise) as Promise<void>;
  expect(held).toBeDefined();
  let released = false;
  void held.then(() => (released = true));
  await vi.waitFor(() => {
    deliverOne();
    expect(released).toBe(true);
  });
  source.stop();
  deliverOne();
  await source.done;
});

test("stopping releases an encoder that is being held", async () => {
  const fake = addon();
  const sim = createServeSim({ addonPath: "/x", load: () => fake.loaded });
  const source = await sim.startVideo({
    simulatorId: "SIM",
    screen: "device",
    viewport: { width: 10, height: 20 },
    signal: new AbortController().signal,
    deliver: (_unit, signal) =>
      new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve())),
  });
  const push = fake.frames[0]!;
  push(description, 10, 20, 1);
  const answers = [1, 2, 3, 4, 5].map(() => push(key, 10, 20, 2));
  const held = answers.find((answer) => answer instanceof Promise) as Promise<void>;
  source.stop();
  await held;
  await source.done;
});

test("a Duo's Action button goes through its guest helper, even with Device Hub on", async () => {
  const f = duoFixture({ held: true });
  const bridge = await f.open();
  await bridge.sendInput({ input: { kind: "button", value: "action" } });
  expect(f.fake.hid.buttonHid).toHaveBeenCalledWith(0xff00, 0x66, "press");
  expect(f.fallback).not.toHaveBeenCalled();
});

test("without its guest helper a held Duo's Action is left to XCTest", async () => {
  const f = duoFixture({ held: true, helper: "" });
  const bridge = await f.open();
  await bridge.sendInput({ input: { kind: "button", value: "action" } });
  expect(f.fake.hid.buttonHid).not.toHaveBeenCalled();
  expect(f.fallback).toHaveBeenCalledTimes(1);
});
