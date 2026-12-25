import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { expect, test, vi } from "vitest";
import { createCarPlayScreen, resolveBaguette } from "./carplay.js";
import type { IosInputTarget } from "./ios-runtime.js";
import type { NativeInteractionSession } from "./interaction.js";

function fixture(answer = '{"ok":true}') {
  const sent: unknown[] = [];
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  stdin.on("data", (chunk: Buffer) => {
    sent.push(JSON.parse(chunk.toString()));
    stdout.write(`${answer}\n`);
  });
  const child = Object.assign(new EventEmitter(), {
    stdin,
    stdout,
    stderr: new PassThrough(),
    stop: vi.fn(async () => {}),
  });
  const spawn = vi.fn(() => child);
  const session = {
    signal: new AbortController().signal,
    assertAuthorized: () => {},
    sendInput: (envelope: { input: unknown }) => envelope.input,
  } as unknown as NativeInteractionSession;
  const target = {
    simulatorId: "SIM",
    viewport: { width: 720, height: 480 },
    verifyTarget: async () => true,
    session,
  } as unknown as IosInputTarget & { session: NativeInteractionSession };
  const screen = createCarPlayScreen({
    executable: "/bundle/Baguette",
    environment: {},
    spawn: spawn as never,
  });
  return { sent, child, spawn, bridge: () => screen.input.start(target) };
}

test("sends a touch as a tap, and as a top-edge tap on the navigation bar", async () => {
  const f = fixture();
  const bridge = await f.bridge();
  for (const y of [240, 20]) {
    await bridge.sendInput({ input: { kind: "touch", action: "down", pointerId: 0, x: 600, y } });
    await bridge.sendInput({ input: { kind: "touch", action: "up", pointerId: 0, x: 600, y } });
  }
  expect(f.sent).toEqual([
    { type: "tap", x: 600, y: 240, width: 720, height: 480 },
    { type: "tap", x: 600, y: 20, width: 720, height: 480, edge: "top" },
  ]);
  expect(f.spawn).toHaveBeenCalledWith(
    "/bundle/Baguette",
    ["input", "--udid", "SIM", "--display", "carplay", "--require-existing-display"],
    expect.anything(),
  );
  await bridge.stop();
  expect(f.child.stop).toHaveBeenCalled();
});

test("sends a swipe in seconds", async () => {
  const f = fixture();
  const bridge = await f.bridge();
  await bridge.sendInput({
    input: { kind: "swipe", x1: 10, y1: 200, x2: 300, y2: 200, durationMs: 250 },
  });
  expect(f.sent).toEqual([
    {
      type: "swipe",
      startX: 10,
      startY: 200,
      endX: 300,
      endY: 200,
      width: 720,
      height: 480,
      duration: 0.25,
    },
  ]);
});

test("fails a gesture the helper refuses and refuses typing without sending it", async () => {
  const f = fixture('{"ok":false}');
  const bridge = await f.bridge();
  await expect(
    bridge.sendInput({ input: { kind: "swipe", x1: 1, y1: 1, x2: 2, y2: 2, durationMs: 1 } }),
  ).rejects.toThrow("NATIVE_CARPLAY_INPUT_FAILED");
  await expect(bridge.sendInput({ input: { kind: "text", text: "a" } })).rejects.toThrow(
    "NATIVE_INPUT_REFUSED:text-unsupported",
  );
  expect(f.sent).toHaveLength(1);
});

test("is available only on an Apple silicon Mac with the bundled helper", () => {
  const environment = { AMBLE_BAGUETTE_DIR: "/bundle" };
  expect(resolveBaguette(environment, "darwin", "arm64")).toMatch(/Baguette$/u);
  expect(resolveBaguette(environment, "darwin", "x64")).toBeUndefined();
  expect(resolveBaguette({}, "darwin", "arm64")).toBeUndefined();
});

test("retries a simulator that is still warming up, then gives up", async () => {
  const attach = (codes: number[]) => {
    const run = vi.fn(async () => ({ exitCode: codes.shift() ?? 1, stdout: "", stderr: "" }));
    const screen = createCarPlayScreen({
      executable: "/bundle/Baguette",
      environment: {},
      run,
      retryMs: 0,
    });
    const done = screen.attach({
      simulatorId: "SIM",
      scratchRoot: "/scratch",
      signal: new AbortController().signal,
      timeoutMs: 1000,
    });
    return { run, done };
  };
  const slow = attach([1, 0]);
  await slow.done;
  expect(slow.run).toHaveBeenCalledTimes(2);
  const broken = attach([]);
  await expect(broken.done).rejects.toThrow("NATIVE_CARPLAY_UNAVAILABLE");
  expect(broken.run).toHaveBeenCalledTimes(3);
});
