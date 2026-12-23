import {
  POINTER_MOTION_MAX_EVENTS_PER_SECOND,
  type StreamInputEvent,
  type StreamPointerMode,
} from "@getpaseo/protocol/remote-desktop";
import { describe, expect, test, vi } from "vitest";
import { EngineCommandSinkAdapter } from "./engine-command-sink.js";
import { DesktopStreamEngine } from "./engine.js";
import type { StreamCaptureStart } from "./engine.js";
import { directInputEvent } from "./electron-capture-window.js";

/**
 * Viewer to host, with a fake OS sink at the end. The events are serialized the way the viewer
 * puts them on the direct channel and parsed by the host's own channel parser, then pass the real
 * engine: lease, local lock check, capability gate and motion budget.
 */
async function rig(
  options: { pointerModes?: StreamPointerMode[]; grant?: "view" | "control" } = {},
) {
  let locked = false;
  let time = 50_000;
  const applied: StreamInputEvent[] = [];
  const applyInput = vi.fn((event: StreamInputEvent) => {
    applied.push(event);
    return { status: "accepted" as const };
  });
  const releaseInput = vi.fn();
  let started!: StreamCaptureStart;
  const engine = new DesktopStreamEngine({
    directory: {
      list: () => [{ sourceId: "display", kind: "command", title: "Display" }],
      has: (id) => id === "display",
    },
    capabilities: {
      encoders: ["software"],
      directInput: true,
      ...(options.pointerModes ? { pointerModes: options.pointerModes } : {}),
    },
    inputAllowed: (_source, allowLockedDesktop) => !locked || allowLockedDesktop,
    nowMs: () => time,
    pipeline: {
      start: async (input) => {
        started = input;
        return { applyInput, releaseInput, signal: () => true, stop: async () => {} };
      },
    },
  });
  const sink = new EngineCommandSinkAdapter(engine);
  const opened = await sink.open({
    type: "stream.engine.open.request",
    requestId: "r",
    sessionId: "daemon-session",
    sourceId: "display",
    grant: options.grant ?? "control",
    directInput: true,
  });
  await Promise.resolve();
  if (opened.status !== "opened") throw new Error("expected session");
  const lease = (ttlMs: number) =>
    sink.inputLease({
      type: "stream.engine.input.lease",
      sessionId: "daemon-session",
      issuedAtMs: time,
      ttlMs,
    });
  return {
    engine,
    sink,
    applied,
    applyInput,
    releaseInput,
    lease,
    /** What the viewer's channel delivers: JSON text, parsed by the host. */
    viewerSends: (event: unknown) => {
      const parsed = directInputEvent(JSON.stringify(event));
      if (parsed) started.onInput?.(parsed);
      return parsed;
    },
    lock: () => {
      locked = true;
    },
    advance: (ms: number) => {
      time += ms;
    },
  };
}

const relative = (dx: number, dy: number) => ({ kind: "pointer-relative", dx, dy }) as const;
const pen = { kind: "pen", phase: "move", x: 100, y: 200, space: "normalized" } as const;
const touch = { kind: "touch", phase: "down", id: 1, x: 5, y: 6, space: "normalized" } as const;

describe("host with every pointer mode", () => {
  test("relative deltas reach the sink unchanged and in order", async () => {
    const f = await rig({ pointerModes: ["relative", "pen", "touch"] });
    f.lease(1_000);
    f.viewerSends(relative(5, -3));
    f.viewerSends({ kind: "pointer-relative", dx: 0, dy: 0, button: "left", down: true });
    f.viewerSends(relative(-2, 9));
    f.viewerSends({ kind: "pointer-relative", dx: 0, dy: 0, button: "left", down: false });
    expect(f.applied).toEqual([
      relative(5, -3),
      { kind: "pointer-relative", dx: 0, dy: 0, button: "left", down: true },
      relative(-2, 9),
      { kind: "pointer-relative", dx: 0, dy: 0, button: "left", down: false },
    ]);
    await f.engine.close();
  });

  test("pen and touch reach the sink with every field", async () => {
    const f = await rig({ pointerModes: ["relative", "pen", "touch"] });
    f.lease(1_000);
    const stroke = { ...pen, pressure: 800, tiltX: 12, tiltY: -4, barrel: true, eraser: false };
    f.viewerSends(stroke);
    f.viewerSends(touch);
    expect(f.applied).toEqual([stroke, touch]);
    await f.engine.close();
  });

  test("malformed or oversized events never reach the sink", async () => {
    const f = await rig({ pointerModes: ["relative", "pen", "touch"] });
    f.lease(1_000);
    for (const bad of [
      { kind: "pointer-relative", dx: 99_999, dy: 0 },
      { ...pen, pressure: 5_000 },
      { ...touch, id: 10 },
      { ...touch, space: "screen" },
      { kind: "pen", phase: "down" },
    ])
      expect(f.viewerSends(bad)).toBeNull();
    expect(f.applied).toEqual([]);
    await f.engine.close();
  });

  test("the lease is rechecked for every event: waiting motion adds up, withdrawal drops it", async () => {
    const f = await rig({ pointerModes: ["relative"] });
    f.viewerSends(relative(3, 4));
    f.viewerSends(relative(5, -1));
    expect(f.applied).toEqual([]);
    f.lease(1_000);
    expect(f.applied).toEqual([relative(8, 3)]);
    f.lease(0);
    expect(f.releaseInput).toHaveBeenCalledOnce();
    f.viewerSends(relative(1, 1));
    expect(f.applied).toHaveLength(1);
    await f.engine.close();
  });

  test("an expired lease stops motion after one second", async () => {
    const f = await rig({ pointerModes: ["relative"] });
    f.lease(1_000);
    f.viewerSends(relative(1, 1));
    f.advance(1_000);
    f.viewerSends(relative(1, 1));
    expect(f.applied).toHaveLength(1);
    await f.engine.close();
  });

  test("the local lock check runs for pen and touch like any other input", async () => {
    const f = await rig({ pointerModes: ["pen", "touch"] });
    f.lease(1_000);
    f.lock();
    f.viewerSends(pen);
    f.viewerSends(touch);
    expect(f.applied).toEqual([]);
    await f.engine.close();
  });

  test("a view-only session refuses all three", async () => {
    const f = await rig({ pointerModes: ["relative", "pen", "touch"], grant: "view" });
    for (const event of [relative(1, 1), pen, touch])
      await expect(
        f.sink.input({
          type: "stream.engine.input.request",
          sessionId: "daemon-session",
          event,
        } as never),
      ).resolves.toMatchObject({ status: "denied", code: "STREAM_INPUT_DENIED" });
    expect(f.applied).toEqual([]);
    await f.engine.close();
  });

  test("a flood of motion is bounded per second, but presses and lifts always pass", async () => {
    const f = await rig({ pointerModes: ["relative", "pen", "touch"] });
    f.lease(1_000);
    for (let index = 0; index < POINTER_MOTION_MAX_EVENTS_PER_SECOND * 3; index++)
      f.viewerSends(relative(1, 0));
    expect(f.applied).toHaveLength(POINTER_MOTION_MAX_EVENTS_PER_SECOND);
    f.viewerSends({ kind: "pointer-relative", dx: 0, dy: 0, button: "left", down: false });
    f.viewerSends({ ...pen, phase: "up" });
    f.viewerSends({ ...touch, phase: "cancel" });
    expect(f.applied).toHaveLength(POINTER_MOTION_MAX_EVENTS_PER_SECOND + 3);
    // The next second starts a new window.
    f.advance(1_001);
    f.lease(1_000);
    f.viewerSends(relative(1, 0));
    expect(f.applied).toHaveLength(POINTER_MOTION_MAX_EVENTS_PER_SECOND + 4);
    await f.engine.close();
  });
});

describe("host without a mode", () => {
  test("an old host that advertises nothing is never sent relative, pen or touch, and refuses them if sent", async () => {
    const f = await rig();
    expect(f.engine.getCapabilities().pointerModes).toBeUndefined();
    f.lease(1_000);
    f.viewerSends(relative(1, 1));
    f.viewerSends(pen);
    f.viewerSends(touch);
    expect(f.applied).toEqual([]);
    // The absolute path an old host keeps is untouched.
    f.viewerSends({ kind: "pointer", x: 10, y: 10, space: "normalized" });
    expect(f.applied).toEqual([{ kind: "pointer", x: 10, y: 10, space: "normalized" }]);
    await f.engine.close();
  });

  test("only the advertised modes are injected", async () => {
    const f = await rig({ pointerModes: ["relative"] });
    f.lease(1_000);
    f.viewerSends(relative(2, 2));
    f.viewerSends(pen);
    f.viewerSends(touch);
    expect(f.applied).toEqual([relative(2, 2)]);
    await f.engine.close();
  });
});
