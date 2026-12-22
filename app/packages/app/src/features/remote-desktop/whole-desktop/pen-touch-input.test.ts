import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { StreamInputEventSchema } from "@getpaseo/protocol/remote-desktop";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  attachPenTouchInput,
  PEN_TOUCH_MAX_MOTION_PER_SECOND,
  wirePressure,
  wireTilt,
} from "./pen-touch-input";

type Listener = (event: never) => void;

class Surface {
  listeners = new Map<string, Set<Listener>>();
  videoWidth = 1000;
  videoHeight = 500;
  captured = new Set<number>();
  addEventListener(type: string, listener: Listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  removeEventListener(type: string, listener: Listener) {
    this.listeners.get(type)?.delete(listener);
  }
  getBoundingClientRect() {
    return { left: 100, top: 50, width: 1000, height: 500 };
  }
  setPointerCapture(id: number) {
    this.captured.add(id);
  }
  releasePointerCapture(id: number) {
    this.captured.delete(id);
  }
  focus() {}
  count() {
    let total = 0;
    for (const set of this.listeners.values()) total += set.size;
    return total;
  }
  fire(type: string, event: Record<string, unknown>) {
    const state = { stopped: false };
    const full = {
      ...event,
      preventDefault: () => undefined,
      stopImmediatePropagation: () => {
        state.stopped = true;
      },
    };
    for (const listener of this.listeners.get(type) ?? []) {
      if (state.stopped) break;
      listener(full as never);
    }
    return state;
  }
}

function rig(
  options: {
    pen?: boolean;
    touch?: boolean;
    touchMode?: "direct" | "trackpad";
    active?: boolean;
  } = {},
) {
  const surface = new Surface();
  const sent: StreamInputEvent[] = [];
  const flags = {
    pen: options.pen ?? true,
    touch: options.touch ?? true,
    touchMode: options.touchMode ?? "direct",
    active: options.active ?? true,
  };
  let time = 0;
  const frames: Array<() => void> = [];
  const input = attachPenTouchInput({
    element: surface as never,
    send: (event) => sent.push(event),
    active: () => flags.active,
    modes: () => ({ pen: flags.pen, touch: flags.touch }),
    touchMode: () => flags.touchMode,
    now: () => time,
    requestFrame: (run) => frames.push(run),
    cancelFrame: () => {
      frames.length = 0;
    },
  });
  const frame = () => frames.shift()?.();
  /** The viewer's own pointer at (clientX, clientY) is the 0..16384 fraction of the video image. */
  return {
    surface,
    sent,
    flags,
    input,
    frame,
    frames,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

const pen = (extra: Record<string, unknown> = {}) => ({
  pointerId: 1,
  pointerType: "pen",
  button: 0,
  buttons: 1,
  pressure: 0.5,
  tiltX: 10,
  tiltY: -20,
  clientX: 600,
  clientY: 300,
  ...extra,
});
const finger = (id: number, extra: Record<string, unknown> = {}) => ({
  pointerId: id,
  pointerType: "touch",
  button: 0,
  buttons: 1,
  pressure: 0.25,
  clientX: 100,
  clientY: 50,
  ...extra,
});

beforeEach(() => {
  vi.stubGlobal("window", {
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("units", () => {
  test("pressure is 0..1024 and tilt is whole degrees inside the wire bound", () => {
    expect(wirePressure(0)).toBe(0);
    expect(wirePressure(0.5)).toBe(512);
    expect(wirePressure(1)).toBe(1024);
    expect(wirePressure(7)).toBe(1024);
    expect(wirePressure(-1)).toBe(0);
    expect(wirePressure(undefined)).toBe(0);
    expect(wirePressure(Number.NaN)).toBe(0);
    expect(wireTilt(12.6)).toBe(13);
    expect(wireTilt(120)).toBe(90);
    expect(wireTilt(-120)).toBe(-90);
    expect(wireTilt(undefined)).toBe(0);
  });
});

describe("pen", () => {
  test("hover, press, stroke, lift and leave arrive in order with pressure, tilt and position", () => {
    const r = rig();
    r.surface.fire("pointermove", pen({ buttons: 0 }));
    r.frame();
    r.surface.fire("pointerdown", pen());
    r.surface.fire("pointermove", pen({ clientX: 700, clientY: 350, pressure: 0.75 }));
    r.frame();
    r.surface.fire("pointerup", pen({ clientX: 700, clientY: 350, buttons: 0 }));
    expect(r.sent.map((event) => (event.kind === "pen" ? event.phase : event.kind))).toEqual([
      "hover",
      "down",
      "move",
      "up",
    ]);
    expect(r.sent[1]).toEqual({
      kind: "pen",
      phase: "down",
      x: 8192,
      y: 8192,
      space: "normalized",
      pressure: 512,
      tiltX: 10,
      tiltY: -20,
      barrel: false,
      eraser: false,
    });
    expect(r.sent[2]).toMatchObject({ phase: "move", pressure: 768, x: 9830, y: 9830 });
    for (const event of r.sent) expect(StreamInputEventSchema.safeParse(event).success).toBe(true);
  });

  test("a stroke that starts without a hover still announces the pen first", () => {
    const r = rig();
    r.surface.fire("pointerdown", pen());
    expect(r.sent.map((event) => (event.kind === "pen" ? event.phase : "x"))).toEqual([
      "hover",
      "down",
    ]);
  });

  test("the barrel button and the eraser end are reported", () => {
    const r = rig();
    r.surface.fire("pointerdown", pen({ buttons: 1 | 2 }));
    r.surface.fire("pointerup", pen({ buttons: 0 }));
    r.surface.fire("pointerdown", pen({ button: 5, buttons: 32 }));
    const downs = r.sent.filter((event) => event.kind === "pen" && event.phase === "down");
    expect(downs[0]).toMatchObject({ barrel: true, eraser: false });
    expect(downs[1]).toMatchObject({ barrel: false, eraser: true });
  });

  test("a barrel press alone is not a contact", () => {
    const r = rig();
    r.surface.fire("pointerdown", pen({ button: 2, buttons: 2 }));
    expect(r.sent).toEqual([]);
  });

  test("a cancelled stroke is cancelled on the host, never completed", () => {
    const r = rig();
    r.surface.fire("pointerdown", pen());
    r.surface.fire("pointercancel", pen());
    expect(r.sent.at(-1)).toMatchObject({ kind: "pen", phase: "cancel" });
    r.surface.fire("pointerup", pen());
    expect(r.sent.filter((event) => event.kind === "pen" && event.phase === "up")).toEqual([]);
  });

  test("losing capture mid-stroke cancels; the capture release after a lift does not", () => {
    const r = rig();
    r.surface.fire("pointerdown", pen());
    r.surface.fire("pointerup", pen());
    const before = r.sent.length;
    r.surface.fire("lostpointercapture", pen());
    expect(r.sent).toHaveLength(before);
    r.surface.fire("pointerdown", pen());
    r.surface.fire("lostpointercapture", pen());
    expect(r.sent.at(-1)).toMatchObject({ phase: "cancel" });
  });

  test("leaving the screen while hovering takes the pen out of range", () => {
    const r = rig();
    r.surface.fire("pointermove", pen({ buttons: 0 }));
    r.frame();
    r.surface.fire("pointerleave", pen({ buttons: 0 }));
    expect(r.sent.at(-1)).toMatchObject({ kind: "pen", phase: "leave" });
  });

  test("a pen claimed here never also reaches the mouse path", () => {
    const r = rig();
    const later = vi.fn();
    r.surface.addEventListener("pointerdown", later);
    expect(r.surface.fire("pointerdown", pen()).stopped).toBe(true);
    expect(later).not.toHaveBeenCalled();
  });

  test("with pen off it is left to the mouse path untouched", () => {
    const r = rig({ pen: false });
    const later = vi.fn();
    r.surface.addEventListener("pointerdown", later);
    expect(r.surface.fire("pointerdown", pen()).stopped).toBe(false);
    expect(later).toHaveBeenCalledOnce();
    expect(r.sent).toEqual([]);
  });

  test("a stroke that begins outside the video image is ignored", () => {
    const r = rig();
    r.surface.fire("pointerdown", pen({ clientX: 5000 }));
    expect(r.sent).toEqual([]);
  });
});

describe("touch", () => {
  test("maps fingers to contact slots from zero, and reuses a freed slot", () => {
    const r = rig();
    r.surface.fire("pointerdown", finger(41));
    r.surface.fire("pointerdown", finger(42, { clientX: 1100, clientY: 550 }));
    r.surface.fire("pointerup", finger(41));
    r.surface.fire("pointerdown", finger(43));
    expect(r.sent).toEqual([
      expect.objectContaining({ kind: "touch", phase: "down", id: 0, x: 0, y: 0, pressure: 256 }),
      expect.objectContaining({ kind: "touch", phase: "down", id: 1, x: 16384, y: 16384 }),
      expect.objectContaining({ kind: "touch", phase: "up", id: 0 }),
      expect.objectContaining({ kind: "touch", phase: "down", id: 0 }),
    ]);
    for (const event of r.sent) expect(StreamInputEventSchema.safeParse(event).success).toBe(true);
  });

  test("an eleventh finger is ignored, not sent as a tenth id", () => {
    const r = rig();
    for (let id = 0; id < 11; id++) r.surface.fire("pointerdown", finger(100 + id));
    const downs = r.sent.filter((event) => event.kind === "touch" && event.phase === "down");
    expect(downs).toHaveLength(10);
    expect(Math.max(...downs.map((event) => (event.kind === "touch" ? event.id : -1)))).toBe(9);
  });

  test("moves are coalesced per contact and a lift is preceded by its latest move", () => {
    const r = rig();
    r.surface.fire("pointerdown", finger(1));
    r.surface.fire("pointermove", finger(1, { clientX: 200 }));
    r.surface.fire("pointermove", finger(1, { clientX: 300 }));
    r.surface.fire("pointermove", finger(1, { clientX: 400 }));
    expect(r.sent).toHaveLength(1);
    r.surface.fire("pointerup", finger(1, { clientX: 400 }));
    expect(r.sent.map((event) => (event.kind === "touch" ? event.phase : "x"))).toEqual([
      "down",
      "move",
      "up",
    ]);
    expect(r.sent[1]).toMatchObject({ x: Math.round((300 / 1000) * 16384) });
  });

  test("a cancelled contact is cancelled and frees its slot", () => {
    const r = rig();
    r.surface.fire("pointerdown", finger(1));
    r.surface.fire("pointercancel", finger(1));
    expect(r.sent.at(-1)).toMatchObject({ phase: "cancel", id: 0 });
    r.surface.fire("pointerdown", finger(2));
    expect(r.sent.at(-1)).toMatchObject({ phase: "down", id: 0 });
  });

  test("trackpad mode leaves fingers to the existing trackpad path", () => {
    const r = rig({ touchMode: "trackpad" });
    const later = vi.fn();
    r.surface.addEventListener("pointerdown", later);
    expect(r.surface.fire("pointerdown", finger(1)).stopped).toBe(false);
    expect(later).toHaveBeenCalledOnce();
    expect(r.sent).toEqual([]);
  });

  test("a pen is still claimed in trackpad mode, because that mode is about fingers", () => {
    const r = rig({ touchMode: "trackpad" });
    r.surface.fire("pointerdown", pen());
    expect(r.sent.some((event) => event.kind === "pen")).toBe(true);
  });

  test("touch off leaves fingers to the mouse path even in direct mode", () => {
    const r = rig({ touch: false });
    expect(r.surface.fire("pointerdown", finger(1)).stopped).toBe(false);
    expect(r.sent).toEqual([]);
  });
});

describe("bounds and release", () => {
  test("a flood of motion is rate limited, and a lift still goes out at once", () => {
    const r = rig();
    for (let id = 0; id < 10; id++) r.surface.fire("pointerdown", finger(id));
    r.sent.length = 0;
    for (let round = 0; round < 200; round++) {
      for (let id = 0; id < 10; id++)
        r.surface.fire("pointermove", finger(id, { clientX: 100 + round }));
      r.frame();
    }
    const moves = r.sent.filter((event) => event.kind === "touch" && event.phase === "move");
    expect(moves.length).toBeLessThanOrEqual(PEN_TOUCH_MAX_MOTION_PER_SECOND);
    r.surface.fire("pointerup", finger(3));
    expect(r.sent.at(-1)).toMatchObject({ kind: "touch", phase: "up" });
  });

  test("the budget returns each second", () => {
    const r = rig();
    r.surface.fire("pointerdown", finger(1));
    r.sent.length = 0;
    for (let index = 0; index < PEN_TOUCH_MAX_MOTION_PER_SECOND + 50; index++) {
      r.surface.fire("pointermove", finger(1, { clientX: 100 + (index % 500) }));
      r.frame();
    }
    const first = r.sent.length;
    expect(first).toBeLessThanOrEqual(PEN_TOUCH_MAX_MOTION_PER_SECOND);
    r.advance(1_001);
    r.frame();
    expect(r.sent.length).toBeGreaterThan(first);
  });

  test("losing control cancels every contact and the pen", () => {
    const r = rig();
    r.surface.fire("pointerdown", pen());
    r.surface.fire("pointerdown", finger(1));
    r.surface.fire("pointerdown", finger(2));
    r.sent.length = 0;
    r.input.release();
    expect(
      r.sent.map((event) =>
        event.kind === "pen" ? "pen" : `touch${(event as { id: number }).id}`,
      ),
    ).toEqual(["pen", "touch0", "touch1"]);
    expect(r.sent.every((event) => "phase" in event && event.phase === "cancel")).toBe(true);
    r.sent.length = 0;
    r.input.release();
    expect(r.sent).toEqual([]);
  });

  test("an inactive session sends nothing new", () => {
    const r = rig({ active: false });
    r.surface.fire("pointerdown", pen());
    r.surface.fire("pointerdown", finger(1));
    expect(r.sent).toEqual([]);
  });

  test("detach cancels what is held and removes every listener", () => {
    const r = rig();
    r.surface.fire("pointerdown", finger(1));
    r.sent.length = 0;
    r.input.detach();
    expect(r.sent).toEqual([expect.objectContaining({ kind: "touch", phase: "cancel", id: 0 })]);
    expect(r.surface.count()).toBe(0);
  });
});
