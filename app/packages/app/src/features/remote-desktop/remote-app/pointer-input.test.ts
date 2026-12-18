import { afterEach, describe, expect, test, vi } from "vitest";
import {
  attachPointerInput,
  attachDesktopPointerInput,
  createPointerMoveCoalescer,
  normalizePointerPosition,
  toWheelInput,
  videoSurfaceRect,
} from "./pointer-input";
import type { PointerInputElement } from "./pointer-input";

describe("desktop pointer controller event ownership", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  function desktop() {
    const target = new EventTarget();
    const element = Object.assign(target, {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    });
    const emit = (type: string, fields: Record<string, unknown> = {}) =>
      target.dispatchEvent(
        Object.assign(new Event(type), {
          pointerId: 1,
          pointerType: "touch",
          isPrimary: true,
          clientX: 50,
          clientY: 50,
          button: 0,
          ...fields,
        }),
      );
    return { element, emit };
  }
  test("live sensitivity shares both pad surfaces while direct touch and scroll keep their distances", () => {
    vi.useFakeTimers();
    const s = desktop(),
      send = vi.fn();
    const p = attachDesktopPointerInput(s.element, send);
    p.setSensitivity(1.5);
    expect(send).not.toHaveBeenCalled();
    s.emit("pointerdown", { clientX: 25, clientY: 25 });
    s.emit("pointerup", { clientX: 25, clientY: 25 });
    expect(send.mock.calls.map(([event]) => [event.x, event.y, event.down])).toEqual([
      [4096, 4096, true],
      [4096, 4096, false],
    ]);
    send.mockClear();
    p.setMode("trackpad");
    s.emit("pointerdown");
    s.emit("pointermove", { clientX: 60 });
    p.scroll(1, -2);
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "pointer", x: 10650, y: 8192, space: "normalized" },
      { kind: "scroll", dx: 1, dy: -2 },
    ]);
    s.emit("pointercancel");
    send.mockClear();
    const contact = { pointerId: 9, clientX: 0, clientY: 0 };
    p.trackpadContact("begin", contact, 16384, 16384);
    p.setDragging(true);
    send.mockClear();
    p.setSensitivity(0.5);
    expect(send).not.toHaveBeenCalled();
    p.trackpadContact("move", { ...contact, clientX: 20 }, 16384, 16384);
    p.trackpadContact("end", { ...contact, clientX: 20 }, 16384, 16384);
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "pointer", x: 10660, y: 8192, space: "normalized" },
      { kind: "pointer", x: 10660, y: 8192, space: "normalized", down: false, button: "left" },
    ]);
    p.detach();
  });

  test("sensitivity updates never enable revoked, hidden, pinch-owned or disposed input", () => {
    vi.useFakeTimers();
    const doc = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal("document", doc);
    const s = desktop(),
      send = vi.fn();
    let permitted = true;
    const p = attachDesktopPointerInput(
      s.element,
      send,
      () => "contain",
      () => permitted,
    );
    p.setMode("trackpad");
    s.emit("pointerdown");
    p.setDragging(true);
    permitted = false;
    p.setSensitivity(1.5);
    s.emit("pointermove", { clientX: 70 });
    expect(send.mock.calls.map(([event]) => event.down)).toEqual([true, false]);
    send.mockClear();
    const contact = { pointerId: 9, clientX: 0, clientY: 0 };
    p.trackpadContact("begin", contact, 100, 100);
    p.trackpadContact("move", { ...contact, clientX: 20 }, 100, 100);
    p.click();
    permitted = true;
    doc.hidden = true;
    p.setSensitivity(0.5);
    p.trackpadContact("begin", contact, 100, 100);
    p.click();
    doc.hidden = false;
    s.emit("touchstart", { touches: [{}, {}] });
    p.setSensitivity(1.5);
    s.emit("pointerup");
    s.emit("pointerdown", { pointerId: 3 });
    s.emit("pointermove", { pointerId: 3, clientX: 80 });
    p.detach();
    p.setSensitivity(0.5);
    p.trackpadContact("begin", contact, 100, 100);
    p.trackpadContact("move", { ...contact, clientX: 20 }, 100, 100);
    p.click();
    vi.advanceTimersByTime(20);
    expect(send).not.toHaveBeenCalled();
  });

  test("direct default, stale revisions, mode cleanup and canceled contact never click", () => {
    vi.useFakeTimers();
    const s = desktop(),
      send = vi.fn();
    const p = attachDesktopPointerInput(s.element, send);
    s.emit("pointerdown");
    s.emit("pointerup");
    expect(send.mock.calls.map(([event]) => event.down)).toEqual([true, false]);
    send.mockClear();
    expect(p.setMode("trackpad", 2)).toBe(true);
    expect(p.setMode("direct", 1)).toBe(false);
    s.emit("pointerdown");
    p.setDragging(true);
    p.setMode("direct", 3);
    s.emit("pointerup");
    expect(send.mock.calls.map(([event]) => event.down)).toEqual([true, false]);
    send.mockClear();
    p.setMode("trackpad", 4);
    s.emit("pointerdown");
    s.emit("pointercancel");
    s.emit("pointerup");
    expect(send).not.toHaveBeenCalled();
    p.detach();
    expect(p.setMode("direct", 5)).toBe(false);
  });
  test("visibility and authority deny new input; pinch cancels the entire contact", () => {
    const doc = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal("document", doc);
    const s = desktop(),
      send = vi.fn();
    let permitted = true;
    const p = attachDesktopPointerInput(
      s.element,
      send,
      () => "contain",
      () => permitted,
    );
    p.setMode("trackpad");
    s.emit("pointerdown");
    s.emit("touchstart", { touches: [{}, {}] });
    s.emit("pointerup");
    s.emit("pointerdown", { pointerId: 3 });
    s.emit("pointerup", { pointerId: 3 });
    s.emit("touchend", { touches: [{}] });
    s.emit("pointerdown", { pointerId: 4 });
    s.emit("pointerup", { pointerId: 4 });
    expect(send).not.toHaveBeenCalled();
    s.emit("touchend", { touches: [] });
    doc.hidden = true;
    doc.dispatchEvent(new Event("visibilitychange"));
    s.emit("pointerdown");
    s.emit("pointerup");
    p.rightClick();
    doc.hidden = false;
    permitted = false;
    s.emit("wheel", { deltaY: 100 });
    p.setDragging(true);
    expect(send).not.toHaveBeenCalled();
    p.detach();
  });
  test("trackpad keeps mouse and wheel behavior and flushes latest move once", () => {
    vi.useFakeTimers();
    const s = desktop(),
      send = vi.fn();
    const p = attachDesktopPointerInput(s.element, send);
    p.setMode("trackpad");
    s.emit("pointerdown");
    s.emit("pointermove", { clientX: 60 });
    s.emit("pointermove", { clientX: 70 });
    s.emit("wheel", { deltaY: 100, deltaX: 0 });
    expect(send.mock.calls.map(([event]) => event.kind)).toEqual(["pointer", "scroll"]);
    expect(send.mock.calls[0][0]).toMatchObject({ x: 11468, y: 8192 });
    s.emit("pointercancel");
    s.emit("pointerdown", { pointerType: "mouse", pointerId: 2 });
    s.emit("pointerup", { pointerType: "mouse", pointerId: 2 });
    expect(send.mock.calls.slice(-2).map(([event]) => event.down)).toEqual([true, false]);
    p.detach();
  });
  test("dedicated pad uses the same cursor, releases drag and denies stale or inactive input", () => {
    vi.useFakeTimers();
    const s = desktop(),
      send = vi.fn();
    let permitted = true;
    const p = attachDesktopPointerInput(
      s.element,
      send,
      () => "contain",
      () => permitted,
    );
    const contact = { pointerId: 9, clientX: 0, clientY: 0 };
    p.trackpadContact("begin", contact, 100, 100);
    p.click();
    p.scroll(0, 2);
    expect(send).not.toHaveBeenCalled();
    p.setMode("trackpad");
    p.trackpadContact("begin", contact, 100, 100);
    p.trackpadContact("move", { ...contact, clientX: 25 }, 100, 100);
    p.trackpadContact("end", { ...contact, clientX: 25 }, 100, 100);
    vi.advanceTimersByTime(20);
    expect(send).toHaveBeenCalledExactlyOnceWith({
      kind: "pointer",
      x: 12288,
      y: 8192,
      space: "normalized",
    });
    p.click();
    expect(send.mock.calls.slice(-2).map(([event]) => event.down)).toEqual([true, false]);
    p.setDragging(true);
    p.trackpadContact("begin", contact, 100, 100);
    p.trackpadContact("cancel", contact, 100, 100);
    expect(send.mock.calls.at(-1)?.[0]).toMatchObject({ down: false });
    p.scroll(20, -20);
    expect(send.mock.calls.at(-1)?.[0]).toEqual({ kind: "scroll", dx: 4, dy: -4 });
    send.mockClear();
    permitted = false;
    p.trackpadContact("begin", contact, 100, 100);
    p.click();
    p.scroll(0, 1);
    expect(send).not.toHaveBeenCalled();
    p.detach();
    permitted = true;
    p.click();
    expect(send).not.toHaveBeenCalled();
  });
});

describe("normalizePointerPosition", () => {
  test("maps client coordinates into 0..16384 fractions of the surface", () => {
    const rect = { left: 100, top: 50, width: 200, height: 100 };
    expect(normalizePointerPosition(rect, 100, 50)).toEqual({ x: 0, y: 0 });
    expect(normalizePointerPosition(rect, 200, 100)).toEqual({ x: 8192, y: 8192 });
    expect(normalizePointerPosition(rect, 300, 150)).toEqual({ x: 16384, y: 16384 });
  });

  test("clamps outside the surface and rejects a zero-area surface", () => {
    const rect = { left: 0, top: 0, width: 100, height: 100 };
    expect(normalizePointerPosition(rect, -50, 500)).toEqual({ x: 0, y: 16384 });
    expect(normalizePointerPosition({ ...rect, width: 0 }, 10, 10)).toBeNull();
    expect(normalizePointerPosition({ ...rect, height: 0 }, 10, 10)).toBeNull();
  });
});

describe("toWheelInput", () => {
  test("converts pixel deltas into bounded steps", () => {
    expect(toWheelInput(120)).toEqual({ kind: "scroll", dx: 0, dy: -1 });
    expect(toWheelInput(-250)).toEqual({ kind: "scroll", dx: 0, dy: 3 });
    expect(toWheelInput(10_000)).toEqual({ kind: "scroll", dx: 0, dy: -4 });
    expect(toWheelInput(-10_000)).toEqual({ kind: "scroll", dx: 0, dy: 4 });
  });

  test("keeps horizontal scroll independent and equally bounded", () => {
    expect(toWheelInput(0, 120)).toEqual({ kind: "scroll", dx: -1, dy: 0 });
    expect(toWheelInput(120, -250)).toEqual({ kind: "scroll", dx: 3, dy: -1 });
    expect(toWheelInput(0, -10_000)).toEqual({ kind: "scroll", dx: 4, dy: 0 });
    // A sub-step delta still moves one step in the correct direction.
    expect(toWheelInput(10, 10)).toEqual({ kind: "scroll", dx: -1, dy: -1 });
    expect(toWheelInput(0, 0)).toEqual({ kind: "scroll", dx: 0, dy: 0 });
  });
});

describe("createPointerMoveCoalescer", () => {
  afterEach(() => vi.useRealTimers());

  test("holds only the newest move and drops obsolete intermediate points", () => {
    vi.useFakeTimers();
    const send = vi.fn();
    const { coalescer } = createPointerMoveCoalescer(send);
    coalescer.offer({ kind: "pointer", x: 100, y: 100, space: "normalized" });
    coalescer.offer({ kind: "pointer", x: 200, y: 300, space: "normalized" });
    expect(coalescer.pending).toBe(true);
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(32);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenLastCalledWith({ kind: "pointer", x: 200, y: 300, space: "normalized" });
    expect(coalescer.pending).toBe(false);
  });

  test("flush sends the held move immediately and cancel drops it", () => {
    vi.useFakeTimers();
    const send = vi.fn();
    const { coalescer } = createPointerMoveCoalescer(send);
    coalescer.offer({ kind: "pointer", x: 1, y: 2, space: "normalized" });
    coalescer.flush();
    expect(send).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(64);
    expect(send).toHaveBeenCalledTimes(1);

    coalescer.offer({ kind: "pointer", x: 3, y: 4, space: "normalized" });
    coalescer.cancel();
    vi.advanceTimersByTime(64);
    expect(send).toHaveBeenCalledTimes(1);
    expect(coalescer.pending).toBe(false);
  });
});

function fakeSurface(rect = { left: 0, top: 0, width: 100, height: 100 }) {
  const listeners = new Map<string, (event: Event) => void>();
  const element: PointerInputElement = {
    getBoundingClientRect: () => rect,
    addEventListener: (type, listener) => {
      if (typeof listener === "function") listeners.set(type, listener);
    },
    removeEventListener: (type) => {
      listeners.delete(type);
    },
  };
  return {
    element,
    emit: (type: string, event: unknown) => listeners.get(type)?.(event as Event),
    attached: (type: string) => listeners.has(type),
  };
}

describe("attachPointerInput", () => {
  afterEach(() => vi.useRealTimers());

  test("fit rejects letterbox presses while fill maps cropped pixels into the source", () => {
    const send = vi.fn();
    const surface = fakeSurface({ left: 0, top: 0, width: 200, height: 200 });
    surface.element.videoWidth = 200;
    surface.element.videoHeight = 100;
    let fit: "contain" | "cover" = "contain";
    const detach = attachPointerInput(surface.element, send, () => fit);
    surface.emit("pointerdown", { clientX: 100, clientY: 10, button: 0 });
    expect(send).not.toHaveBeenCalled();
    surface.emit("pointerdown", { clientX: 100, clientY: 100, button: 0 });
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ x: 8192, y: 8192 }));
    fit = "cover";
    expect(videoSurfaceRect(surface.element, fit)).toEqual({
      left: -100,
      top: 0,
      width: 400,
      height: 200,
    });
    surface.emit("pointerdown", { clientX: 0, clientY: 100, button: 0 });
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ x: 4096, y: 8192 }));
    detach();
  });

  test("sends normalized pointer movement without a held button, down, up and wheel", () => {
    vi.useFakeTimers();
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(surface.element, send);

    surface.emit("pointermove", { clientX: 50, clientY: 50 });
    vi.advanceTimersByTime(32);
    expect(send).toHaveBeenLastCalledWith({
      kind: "pointer",
      x: 8192,
      y: 8192,
      space: "normalized",
    });

    surface.emit("pointerdown", { clientX: 50, clientY: 25, button: 0 });
    expect(send).toHaveBeenLastCalledWith({
      kind: "pointer",
      x: 8192,
      y: 4096,
      down: true,
      button: "left",
      space: "normalized",
    });
    surface.emit("pointermove", { clientX: 100, clientY: 100 });
    // A button barrier flushes the held move before the next event.
    surface.emit("pointerup", { clientX: 0, clientY: 0, button: 2 });
    expect(send).toHaveBeenLastCalledWith({
      kind: "pointer",
      x: 0,
      y: 0,
      down: false,
      button: "left",
      space: "normalized",
    });
    surface.emit("wheel", { deltaY: 120 });
    expect(send).toHaveBeenLastCalledWith({ kind: "scroll", dx: 0, dy: -1 });

    detach();
    expect(surface.attached("pointerdown")).toBe(false);
    expect(surface.attached("wheel")).toBe(false);
  });

  test("a key press barrier flushes the held move before the keyboard event", () => {
    vi.useFakeTimers();
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(surface.element, send);

    surface.emit("pointermove", { clientX: 30, clientY: 40 });
    expect(send).not.toHaveBeenCalled();
    surface.emit("keydown", { key: "a", code: "KeyA" });
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "pointer", x: 4915, y: 6554, space: "normalized" },
    ]);

    surface.emit("pointermove", { clientX: 10, clientY: 10 });
    surface.emit("keyup", { key: "a", code: "KeyA" });
    expect(send.mock.calls.at(-1)).toEqual([
      { kind: "pointer", x: 1638, y: 1638, space: "normalized" },
    ]);
    detach();
  });

  test("detach removes the key barrier listeners", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(surface.element, send);
    expect(surface.attached("keydown")).toBe(true);
    expect(surface.attached("keyup")).toBe(true);
    detach();
    expect(surface.attached("keydown")).toBe(false);
    expect(surface.attached("keyup")).toBe(false);
  });

  test("coalesces a burst of moves into one newest point before a button barrier", () => {
    vi.useFakeTimers();
    const send = vi.fn();
    const surface = fakeSurface();
    attachPointerInput(surface.element, send);

    surface.emit("pointermove", { clientX: 10, clientY: 10 });
    surface.emit("pointermove", { clientX: 20, clientY: 20 });
    surface.emit("pointermove", { clientX: 30, clientY: 40 });
    expect(send).not.toHaveBeenCalled();

    surface.emit("pointerdown", { clientX: 30, clientY: 40, button: 0 });
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "pointer", x: 4915, y: 6554, space: "normalized" },
      { kind: "pointer", x: 4915, y: 6554, down: true, button: "left", space: "normalized" },
    ]);
  });

  test("cancel releases the button captured on down even when the event has no button", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    attachPointerInput(surface.element, send);
    surface.emit("pointerdown", { clientX: 50, clientY: 50, button: 2 });
    surface.emit("pointercancel", { clientX: 150, clientY: 150, button: -1 });
    expect(send).toHaveBeenLastCalledWith({
      kind: "pointer",
      x: 8192,
      y: 8192,
      down: false,
      button: "right",
      space: "normalized",
    });
  });

  test("lost pointer capture releases the button like a cancel", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(surface.element, send);
    surface.emit("pointerdown", { clientX: 25, clientY: 50, button: 0 });
    surface.emit("lostpointercapture", { clientX: 25, clientY: 50, button: -1 });
    expect(send).toHaveBeenLastCalledWith({
      kind: "pointer",
      x: 4096,
      y: 8192,
      down: false,
      button: "left",
      space: "normalized",
    });
    detach();
  });

  test("cancel uses the last valid point when the video collapses during a drag", () => {
    const send = vi.fn();
    const rect = { left: 0, top: 0, width: 100, height: 100 };
    const surface = fakeSurface(rect);
    attachPointerInput(surface.element, send);
    surface.emit("pointerdown", { clientX: 25, clientY: 50, button: 1 });
    rect.width = 0;
    rect.height = 0;
    surface.emit("pointercancel", { clientX: 0, clientY: 0, button: -1 });
    expect(send).toHaveBeenLastCalledWith({
      kind: "pointer",
      x: 4096,
      y: 8192,
      down: false,
      button: "middle",
      space: "normalized",
    });
  });

  test("locked movement accumulates relative position and releases a held button on blur", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    let locked = true;
    const detach = attachPointerInput(
      surface.element,
      send,
      () => "contain",
      () => locked,
    );
    surface.emit("pointermove", { clientX: 0, clientY: 0, movementX: 25, movementY: -25 });
    surface.emit("pointermove", { clientX: 0, clientY: 0, movementX: 1, movementY: 1 });
    vi.useFakeTimers();
    // Flush through a barrier rather than advancing a frame timer.
    surface.emit("pointerdown", { clientX: 0, clientY: 0, movementX: 0, movementY: 0, button: 2 });
    vi.useRealTimers();
    expect(send).toHaveBeenLastCalledWith({
      kind: "pointer",
      x: 12452,
      y: 4260,
      down: true,
      button: "right",
      space: "normalized",
    });
    surface.emit("blur", {});
    expect(send).toHaveBeenLastCalledWith({
      kind: "pointer",
      x: 12452,
      y: 4260,
      down: false,
      button: "right",
      space: "normalized",
    });
    locked = false;
    detach();
  });

  test("a null surface is a no-op detach", () => {
    expect(() => attachPointerInput(null, vi.fn())()).not.toThrow();
  });
});

const touch = (clientX: number, clientY: number) => ({
  clientX,
  clientY,
  button: 0,
  pointerType: "touch",
  isPrimary: true,
});

describe("touch contacts", () => {
  test("a first touch is a tap candidate and sends nothing, even after a long wait", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(surface.element, send);
    surface.emit("pointerdown", touch(50, 50));
    expect(send).not.toHaveBeenCalled();
    detach();
  });

  test("a slow second finger still cancels the pending tap before any click", () => {
    vi.useFakeTimers();
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(
      surface.element,
      send,
      () => "contain",
      () => false,
      {
        dragThresholdPx: 10,
      },
    );
    surface.emit("pointerdown", touch(50, 50));
    vi.advanceTimersByTime(60);
    // Nothing fires on a hold: only a lift or deliberate travel commits.
    expect(send).not.toHaveBeenCalled();
    surface.emit("touchstart", { touches: [{}, {}] });
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5_000);
    expect(send).not.toHaveBeenCalled();
    detach();
  });

  test("a lifted contact inside the travel threshold is one balanced click", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(
      surface.element,
      send,
      () => "contain",
      () => false,
      { dragThresholdPx: 10 },
    );
    surface.emit("pointerdown", touch(50, 50));
    // Contact jitter under the threshold stays a candidate.
    surface.emit("pointermove", touch(53, 52));
    expect(send).not.toHaveBeenCalled();
    surface.emit("pointerup", touch(52, 51));
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "pointer", x: 8520, y: 8356, down: true, button: "left", space: "normalized" },
      { kind: "pointer", x: 8520, y: 8356, down: false, button: "left", space: "normalized" },
    ]);
    detach();
  });

  test("pointercancel discards a pending tap with zero clicks", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(surface.element, send);
    surface.emit("pointerdown", touch(50, 50));
    surface.emit("pointercancel", touch(50, 50));
    expect(send).not.toHaveBeenCalled();
    detach();
  });

  test("lost pointer capture discards a pending tap with zero clicks", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(surface.element, send);
    surface.emit("pointerdown", touch(50, 50));
    surface.emit("lostpointercapture", touch(50, 50));
    expect(send).not.toHaveBeenCalled();
    detach();
  });

  test("blur discards a pending tap with zero clicks", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(surface.element, send);
    surface.emit("pointerdown", touch(50, 50));
    surface.emit("blur", {});
    expect(send).not.toHaveBeenCalled();
    detach();
  });

  test("travel beyond the threshold promotes the candidate into a deliberate drag", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(
      surface.element,
      send,
      () => "contain",
      () => false,
      { dragThresholdPx: 10 },
    );
    surface.emit("pointerdown", touch(50, 50));
    surface.emit("pointermove", touch(53, 52));
    expect(send).not.toHaveBeenCalled();
    surface.emit("pointermove", touch(80, 50));
    expect(send).toHaveBeenLastCalledWith({
      kind: "pointer",
      x: 13107,
      y: 8192,
      down: true,
      button: "left",
      space: "normalized",
    });
    surface.emit("pointerup", touch(80, 50));
    expect(send).toHaveBeenLastCalledWith({
      kind: "pointer",
      x: 13107,
      y: 8192,
      down: false,
      button: "left",
      space: "normalized",
    });
    detach();
  });

  test("a drag lifted outside the mapped image still releases the button", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(
      surface.element,
      send,
      () => "contain",
      () => false,
      { dragThresholdPx: 10 },
    );
    surface.emit("pointerdown", touch(20, 20));
    surface.emit("pointermove", touch(40, 20));
    surface.emit("pointerup", touch(150, 20));
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "pointer", x: 6554, y: 3277, down: true, button: "left", space: "normalized" },
      { kind: "pointer", x: 6554, y: 3277, down: false, button: "left", space: "normalized" },
    ]);
    detach();
  });

  test("a drag whose video collapses mid-gesture releases at the last valid point", () => {
    const send = vi.fn();
    const rect = { left: 0, top: 0, width: 100, height: 100 };
    const surface = fakeSurface(rect);
    const detach = attachPointerInput(
      surface.element,
      send,
      () => "contain",
      () => false,
      { dragThresholdPx: 10 },
    );
    surface.emit("pointerdown", touch(20, 20));
    surface.emit("pointermove", touch(40, 20));
    rect.width = 0;
    rect.height = 0;
    surface.emit("pointerup", touch(40, 20));
    expect(send.mock.calls.at(-1)).toEqual([
      {
        kind: "pointer",
        x: 6554,
        y: 3277,
        down: false,
        button: "left",
        space: "normalized",
      },
    ]);
    detach();
  });

  test("detach releases a drag whose lift never arrived", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(
      surface.element,
      send,
      () => "contain",
      () => false,
      { dragThresholdPx: 10 },
    );
    surface.emit("pointerdown", touch(20, 20));
    surface.emit("pointermove", touch(40, 20));
    detach();
    expect(send.mock.calls.at(-1)).toEqual([
      {
        kind: "pointer",
        x: 6554,
        y: 3277,
        down: false,
        button: "left",
        space: "normalized",
      },
    ]);
  });

  test("a second finger cancels a pending tap and never synthesizes a click", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(surface.element, send);
    surface.emit("pointerdown", touch(50, 50));
    surface.emit("touchstart", { touches: [{}, {}] });
    surface.emit("pointerup", touch(50, 50));
    expect(send).not.toHaveBeenCalled();
    detach();
  });

  test("a second finger releases an established drag exactly once", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(
      surface.element,
      send,
      () => "contain",
      () => false,
      { dragThresholdPx: 10 },
    );
    surface.emit("pointerdown", touch(20, 20));
    surface.emit("pointermove", touch(40, 20));
    expect(send).toHaveBeenCalledTimes(1);
    surface.emit("touchstart", { touches: [{}, {}] });
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "pointer", x: 6554, y: 3277, down: true, button: "left", space: "normalized" },
      { kind: "pointer", x: 6554, y: 3277, down: false, button: "left", space: "normalized" },
    ]);
    detach();
  });

  test("the gesture owns every contact until all fingers have lifted", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(surface.element, send);
    surface.emit("touchstart", { touches: [{}, {}] });
    surface.emit("touchend", { touches: [{}] });
    // One finger is still down: the remaining contact stays gesture-owned.
    surface.emit("pointerdown", touch(50, 50));
    surface.emit("pointermove", touch(90, 90));
    surface.emit("pointerup", touch(90, 90));
    expect(send).not.toHaveBeenCalled();

    surface.emit("touchend", { touches: [] });
    surface.emit("pointerdown", touch(50, 50));
    surface.emit("pointerup", touch(50, 50));
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "pointer", x: 8192, y: 8192, down: true, button: "left", space: "normalized" },
      { kind: "pointer", x: 8192, y: 8192, down: false, button: "left", space: "normalized" },
    ]);
    detach();
  });

  test("a non-primary touch contact is ignored", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(surface.element, send);
    surface.emit("pointerdown", { ...touch(50, 50), isPrimary: false });
    surface.emit("pointerup", { ...touch(50, 50), isPrimary: false });
    expect(send).not.toHaveBeenCalled();
    detach();
  });

  test("detach releases a held mouse button after flushing the last move", () => {
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(surface.element, send);
    surface.emit("pointerdown", { clientX: 20, clientY: 20, button: 0 });
    surface.emit("pointermove", { clientX: 60, clientY: 60 });
    detach();
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "pointer", x: 3277, y: 3277, down: true, button: "left", space: "normalized" },
      { kind: "pointer", x: 9830, y: 9830, space: "normalized" },
      { kind: "pointer", x: 9830, y: 9830, down: false, button: "left", space: "normalized" },
    ]);
  });
});

describe("wheel accumulation", () => {
  test("a surface sends nothing for travel that has not reached a notch", () => {
    vi.useFakeTimers();
    const send = vi.fn();
    const surface = fakeSurface();
    const detach = attachPointerInput(surface.element, send);
    for (let event = 0; event < 5; event += 1) surface.emit("wheel", { deltaY: 4 });
    expect(send).toHaveBeenCalledExactlyOnceWith({ kind: "scroll", dx: 0, dy: -1 });
    detach();
    vi.useRealTimers();
  });
});

describe("mouse buttons, touch long-press, double-tap, and fullscreen click capture", () => {
  const createEvent = (type: string, fields: Record<string, unknown> = {}) => {
    const { timeStamp, ...rest } = fields;
    const event = Object.assign(new Event(type, { cancelable: true }), rest);
    if (typeof timeStamp === "number")
      Object.defineProperty(event, "timeStamp", { value: timeStamp, configurable: true });
    return event;
  };

  test.each([
    [0, "left"],
    [1, "middle"],
    [2, "right"],
  ] as const)("mouse button %s is pressed and released as %s", (button, name) => {
    const send = vi.fn();
    const element = Object.assign(new EventTarget(), {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    });
    const detach = attachPointerInput(element, send);
    element.dispatchEvent(
      createEvent("pointerdown", {
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
        clientX: 50,
        clientY: 50,
        button,
      }),
    );
    element.dispatchEvent(
      createEvent("pointerup", {
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
        clientX: 50,
        clientY: 50,
        button,
      }),
    );
    expect(send.mock.calls.map(([event]) => [event.button, event.down])).toEqual([
      [name, true],
      [name, false],
    ]);
    detach();
  });

  test("stationary touch long-press sends right-click on release without firing during pinch", () => {
    const send = vi.fn();
    const element = Object.assign(new EventTarget(), {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    });
    const emit = (type: string, fields: Record<string, unknown> = {}) =>
      element.dispatchEvent(
        createEvent(type, {
          pointerId: 1,
          pointerType: "touch",
          isPrimary: true,
          clientX: 50,
          clientY: 50,
          button: 0,
          ...fields,
        }),
      );
    const detach = attachPointerInput(element, send);
    emit("pointerdown", { timeStamp: 1000 });
    // Nothing is sent while still pressed, so a slow second finger cannot be clicked.
    expect(send).not.toHaveBeenCalled();
    emit("pointerup", { timeStamp: 1650 });
    expect(send.mock.calls.map(([event]) => [event.button, event.down])).toEqual([
      ["right", true],
      ["right", false],
    ]);
    detach();
  });

  test("fullscreen click capture prevents browser contextmenu, autoscroll, auxclick, and wheel only when active", () => {
    let capture = false;
    let allowed = true;
    const send = vi.fn();
    const element = Object.assign(new EventTarget(), {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    });
    const dispatch = (type: string, fields: Record<string, unknown> = {}) => {
      const event = createEvent(type, fields);
      element.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const input = attachDesktopPointerInput(
      element,
      send,
      () => "contain",
      () => allowed,
      {
        captureClicks: () => capture,
      },
    );
    expect(dispatch("contextmenu")).toBe(false);
    expect(dispatch("mousedown", { button: 1 })).toBe(false);
    expect(dispatch("auxclick", { button: 2 })).toBe(false);
    expect(dispatch("wheel", { deltaY: 120 })).toBe(false);

    capture = true;
    expect(dispatch("contextmenu")).toBe(true);
    expect(dispatch("mousedown", { button: 1 })).toBe(true);
    expect(dispatch("mousedown", { button: 3 })).toBe(true);
    expect(dispatch("mousedown", { button: 0 })).toBe(false);
    expect(dispatch("auxclick", { button: 2 })).toBe(true);
    expect(dispatch("wheel", { deltaY: 120 })).toBe(true);
    expect(
      dispatch("pointerdown", {
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
        clientX: 50,
        clientY: 50,
        button: 2,
      }),
    ).toBe(true);
    expect(send.mock.calls.at(-1)?.[0]).toMatchObject({
      kind: "pointer",
      button: "right",
      down: true,
    });
    expect(
      dispatch("pointerup", {
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
        clientX: 50,
        clientY: 50,
        button: 2,
      }),
    ).toBe(false);

    // When input is disallowed (e.g. view-only or inactive), nothing is captured or sent.
    allowed = false;
    const before = send.mock.calls.length;
    expect(dispatch("contextmenu")).toBe(false);
    expect(dispatch("mousedown", { button: 1 })).toBe(false);
    expect(send).toHaveBeenCalledTimes(before);
    input.detach();
  });

  test.each([3, 4])(
    "side button %s sends nothing and leaves a held left button alone",
    (button) => {
      const send = vi.fn();
      const element = Object.assign(new EventTarget(), {
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
      });
      const emit = (type: string, fields: Record<string, unknown> = {}) =>
        element.dispatchEvent(
          createEvent(type, {
            pointerId: 1,
            pointerType: "mouse",
            isPrimary: true,
            clientX: 50,
            clientY: 50,
            button: 0,
            ...fields,
          }),
        );
      const detach = attachPointerInput(element, send);
      emit("pointerdown", { button });
      emit("pointerup", { button });
      expect(send).not.toHaveBeenCalled();
      emit("pointerdown", { button: 0 });
      emit("pointerup", { button });
      expect(send.mock.calls.map(([event]) => [event.button, event.down])).toEqual([
        ["left", true],
      ]);
      detach();
    },
  );

  test("a quick second touch tap nearby repeats the first tap's point", () => {
    const send = vi.fn();
    const element = Object.assign(new EventTarget(), {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    });
    const tap = (clientX: number, clientY: number, at: number) => {
      element.dispatchEvent(
        createEvent("pointerdown", {
          pointerId: 1,
          pointerType: "touch",
          isPrimary: true,
          clientX,
          clientY,
          button: 0,
          timeStamp: at,
        }),
      );
      element.dispatchEvent(
        createEvent("pointerup", {
          pointerId: 1,
          pointerType: "touch",
          isPrimary: true,
          clientX,
          clientY,
          button: 0,
          timeStamp: at + 60,
        }),
      );
    };
    const detach = attachPointerInput(element, send);
    tap(50, 50, 1000);
    tap(60, 58, 1250);
    expect(send.mock.calls.map(([event]) => event)).toEqual([
      { kind: "pointer", x: 8192, y: 8192, down: true, button: "left", space: "normalized" },
      { kind: "pointer", x: 8192, y: 8192, down: false, button: "left", space: "normalized" },
      { kind: "pointer", x: 8192, y: 8192, down: true, button: "left", space: "normalized" },
      { kind: "pointer", x: 8192, y: 8192, down: false, button: "left", space: "normalized" },
    ]);
    // Distant second tap keeps its own point.
    tap(50, 50, 3000);
    tap(90, 90, 3250);
    const own = normalizePointerPosition({ left: 0, top: 0, width: 100, height: 100 }, 90, 90)!;
    expect(send.mock.calls.slice(6).map(([event]) => event)).toEqual([
      { kind: "pointer", ...own, down: true, button: "left", space: "normalized" },
      { kind: "pointer", ...own, down: false, button: "left", space: "normalized" },
    ]);
    detach();
  });
});
