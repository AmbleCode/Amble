import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { POINTER_RELATIVE_MAX_DELTA } from "@getpaseo/protocol/remote-desktop";
import { describe, expect, test, vi } from "vitest";
import {
  attachCapturedMouse,
  CAPTURED_MOUSE_MIN_INTERVAL_MS,
  CAPTURE_RELEASE_SHORTCUT,
  isCaptureReleaseShortcut,
  scaleMovement,
  splitMovement,
  type CapturedMouseState,
} from "./captured-mouse";

type Listener = (event: never) => void;

class Target {
  listeners = new Map<string, Set<Listener>>();
  addEventListener(type: string, listener: Listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  removeEventListener(type: string, listener: Listener) {
    this.listeners.get(type)?.delete(listener);
  }
  count() {
    let total = 0;
    for (const set of this.listeners.values()) total += set.size;
    return total;
  }
  /** Returns whether anything stopped the event before it reached later listeners. */
  fire(type: string, event: Record<string, unknown> = {}) {
    const state = { stopped: false, prevented: false };
    const full = {
      ...event,
      preventDefault: () => {
        state.prevented = true;
      },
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

function rig(options: { active?: () => boolean; scale?: { x: number; y: number } } = {}) {
  const element = Object.assign(new Target(), {
    requestPointerLock: vi.fn(() => Promise.resolve()),
  });
  const doc = Object.assign(new Target(), {
    pointerLockElement: null as unknown,
    hidden: false,
    exitPointerLock: vi.fn(function (this: unknown) {
      doc.pointerLockElement = null;
      doc.fire("pointerlockchange");
    }),
  });
  const win = new Target();
  const sent: StreamInputEvent[] = [];
  const states: CapturedMouseState[] = [];
  let time = 1_000;
  const frames: Array<() => void> = [];
  const active = { value: true };
  const mouse = attachCapturedMouse({
    element,
    document: doc,
    window: win,
    send: (event) => sent.push(event),
    active: options.active ?? (() => active.value),
    scale: () => options.scale ?? { x: 1, y: 1 },
    onChange: (state) => states.push(state),
    now: () => time,
    requestFrame: (run) => frames.push(run),
    cancelFrame: () => {
      frames.length = 0;
    },
    setInterval: () => 1,
    clearInterval: () => undefined,
  });
  const runFrame = () => {
    const run = frames.shift();
    run?.();
  };
  const lock = () => {
    doc.pointerLockElement = element;
    doc.fire("pointerlockchange");
  };
  /** The person clicks the screen to start, and the browser grants the lock. */
  const capture = () => {
    element.fire("pointerdown", { pointerType: "mouse", button: 0 });
    element.fire("pointerup", { pointerType: "mouse", button: 0 });
    lock();
  };
  const move = (movementX: number, movementY: number) =>
    element.fire("pointermove", { pointerType: "mouse", movementX, movementY });
  return {
    mouse,
    element,
    doc,
    win,
    sent,
    states,
    active,
    frames,
    runFrame,
    lock,
    capture,
    move,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

const last = (states: CapturedMouseState[]) => states.at(-1);

describe("scaleMovement and splitMovement", () => {
  test("carries the fraction so slow movement is delayed, never lost", () => {
    let carry = 0;
    let total = 0;
    for (let index = 0; index < 10; index++) {
      const step = scaleMovement(1, 0.25, carry);
      carry = step.carry;
      total += step.whole;
    }
    expect(total).toBe(2);
    expect(carry).toBeCloseTo(0.5);
    expect(scaleMovement(-3, 1.5, 0)).toEqual({ whole: -4, carry: -0.5 });
  });

  test("ignores a non-finite movement or scale", () => {
    expect(scaleMovement(Number.NaN, 1, 0.25)).toEqual({ whole: 0, carry: 0.25 });
    expect(scaleMovement(5, 0, 0)).toEqual({ whole: 0, carry: 0 });
  });

  test("splits a large total into wire-sized moves and drops a runaway backlog", () => {
    expect(splitMovement(0, 0)).toEqual([]);
    expect(splitMovement(5, -6)).toEqual([{ kind: "pointer-relative", dx: 5, dy: -6 }]);
    const split = splitMovement(POINTER_RELATIVE_MAX_DELTA * 2 + 10, 0);
    expect(split.map((event) => event.dx)).toEqual([
      POINTER_RELATIVE_MAX_DELTA,
      POINTER_RELATIVE_MAX_DELTA,
      10,
    ]);
    expect(splitMovement(1_000_000, -1_000_000)).toHaveLength(4);
    for (const event of splitMovement(1_000_000, -1_000_000)) {
      expect(Math.abs(event.dx)).toBeLessThanOrEqual(POINTER_RELATIVE_MAX_DELTA);
      expect(Math.abs(event.dy)).toBeLessThanOrEqual(POINTER_RELATIVE_MAX_DELTA);
    }
  });
});

describe("release shortcut", () => {
  test("is Ctrl+Alt+Shift+M by physical key and nothing weaker", () => {
    expect(CAPTURE_RELEASE_SHORTCUT.label).toBe("Ctrl+Alt+Shift+M");
    const full = { code: "KeyM", ctrlKey: true, altKey: true, shiftKey: true };
    expect(isCaptureReleaseShortcut(full)).toBe(true);
    expect(isCaptureReleaseShortcut({ ...full, shiftKey: false })).toBe(false);
    expect(isCaptureReleaseShortcut({ ...full, ctrlKey: false })).toBe(false);
    expect(isCaptureReleaseShortcut({ ...full, altKey: false })).toBe(false);
    expect(isCaptureReleaseShortcut({ ...full, metaKey: true })).toBe(false);
    expect(isCaptureReleaseShortcut({ ...full, code: "KeyN" })).toBe(false);
  });
});

describe("capturing", () => {
  test("is off until enabled: a click is an ordinary click and no lock is requested", () => {
    const r = rig();
    const down = r.element.fire("pointerdown", { pointerType: "mouse", button: 0 });
    expect(down.stopped).toBe(false);
    expect(r.element.requestPointerLock).not.toHaveBeenCalled();
    expect(r.states).toEqual([]);
  });

  test("a click on the screen asks for the lock and is not itself sent as a click", () => {
    const r = rig();
    r.mouse.setEnabled(true);
    expect(last(r.states)).toEqual({ armed: true, captured: false });
    const down = r.element.fire("pointerdown", { pointerType: "mouse", button: 0 });
    expect(down.stopped).toBe(true);
    expect(r.element.requestPointerLock).toHaveBeenCalledWith({ unadjustedMovement: true });
    const up = r.element.fire("pointerup", { pointerType: "mouse", button: 0 });
    expect(up.stopped).toBe(true);
    r.lock();
    expect(last(r.states)).toEqual({ armed: false, captured: true });
    expect(r.sent).toEqual([]);
  });

  test("only the primary mouse button, and not touch or pen, starts a capture", () => {
    const r = rig();
    r.mouse.setEnabled(true);
    r.element.fire("pointerdown", { pointerType: "mouse", button: 2 });
    r.element.fire("pointerdown", { pointerType: "touch", button: 0 });
    r.element.fire("pointerdown", { pointerType: "pen", button: 0 });
    expect(r.element.requestPointerLock).not.toHaveBeenCalled();
  });

  test("a browser without the unadjusted option gets the ordinary lock", async () => {
    const r = rig();
    r.element.requestPointerLock
      .mockImplementationOnce(() => Promise.reject(new Error("NotSupportedError")))
      .mockImplementation(() => Promise.resolve());
    r.mouse.setEnabled(true);
    r.element.fire("pointerdown", { pointerType: "mouse", button: 0 });
    await Promise.resolve();
    await Promise.resolve();
    expect(r.element.requestPointerLock.mock.calls).toEqual([[{ unadjustedMovement: true }], []]);
  });

  test("a refused lock reports an error and leaves the option armed", async () => {
    const r = rig();
    r.element.requestPointerLock.mockImplementation(() => Promise.reject(new Error("denied")));
    r.mouse.setEnabled(true);
    r.element.fire("pointerdown", { pointerType: "mouse", button: 0 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(last(r.states)).toMatchObject({ captured: false, releasedBy: "error" });
    // A later click may try again.
    r.element.requestPointerLock.mockImplementation(() => Promise.resolve());
    r.element.fire("pointerdown", { pointerType: "mouse", button: 0 });
    expect(r.element.requestPointerLock).toHaveBeenCalledTimes(3);
  });

  test("a lock that arrives after control ended is given straight back", () => {
    const r = rig();
    r.mouse.setEnabled(true);
    r.element.fire("pointerdown", { pointerType: "mouse", button: 0 });
    r.active.value = false;
    r.lock();
    expect(r.doc.exitPointerLock).toHaveBeenCalled();
    expect(last(r.states)?.captured).not.toBe(true);
  });
});

describe("relative movement", () => {
  test("sums movement into one event per frame and sends nothing as a position", () => {
    const r = rig();
    r.mouse.setEnabled(true);
    r.capture();
    r.move(3, 4);
    r.move(-1, 2);
    r.move(5, 5);
    expect(r.sent).toEqual([]);
    r.runFrame();
    expect(r.sent).toEqual([{ kind: "pointer-relative", dx: 7, dy: 11 }]);
    expect(r.sent.some((event) => event.kind === "pointer")).toBe(false);
  });

  test("scales to host pixels and keeps the remainder for the next frame", () => {
    const r = rig({ scale: { x: 1.5, y: 1.5 } });
    r.mouse.setEnabled(true);
    r.capture();
    r.move(1, 1);
    r.runFrame();
    expect(r.sent).toEqual([{ kind: "pointer-relative", dx: 1, dy: 1 }]);
    r.advance(CAPTURED_MOUSE_MIN_INTERVAL_MS);
    r.move(1, 1);
    r.runFrame();
    expect(r.sent.at(-1)).toEqual({ kind: "pointer-relative", dx: 2, dy: 2 });
  });

  test("never sends faster than the minimum interval, and no movement is lost", () => {
    const r = rig();
    r.mouse.setEnabled(true);
    r.capture();
    r.move(2, 0);
    r.runFrame();
    expect(r.sent).toHaveLength(1);
    r.advance(1);
    r.move(3, 0);
    r.runFrame();
    expect(r.sent).toHaveLength(1);
    r.advance(CAPTURED_MOUSE_MIN_INTERVAL_MS);
    r.runFrame();
    expect(r.sent).toEqual([
      { kind: "pointer-relative", dx: 2, dy: 0 },
      { kind: "pointer-relative", dx: 3, dy: 0 },
    ]);
  });

  test("a flood of moves is bounded to a few wire events per flush", () => {
    const r = rig();
    r.mouse.setEnabled(true);
    r.capture();
    for (let index = 0; index < 10_000; index++) r.move(2_000, -2_000);
    r.runFrame();
    expect(r.sent.length).toBeLessThanOrEqual(4);
    for (const event of r.sent) {
      if (event.kind !== "pointer-relative") throw new Error("expected relative");
      expect(Math.abs(event.dx)).toBeLessThanOrEqual(POINTER_RELATIVE_MAX_DELTA);
    }
  });

  test("ignores non-finite movement and pointers that are not a mouse", () => {
    const r = rig();
    r.mouse.setEnabled(true);
    r.capture();
    r.move(Number.NaN, 5);
    r.element.fire("pointermove", { pointerType: "pen", movementX: 9, movementY: 9 });
    r.runFrame();
    expect(r.sent).toEqual([]);
  });

  test("the absolute pointer path never sees a captured event", () => {
    const r = rig();
    r.mouse.setEnabled(true);
    r.capture();
    expect(r.move(1, 1).stopped).toBe(true);
    expect(r.element.fire("pointerdown", { pointerType: "mouse", button: 0 }).stopped).toBe(true);
    expect(r.element.fire("contextmenu").prevented).toBe(true);
    expect(r.element.fire("auxclick").stopped).toBe(true);
  });
});

describe("buttons and wheel", () => {
  test("a button flushes pending movement first, then moves nothing", () => {
    const r = rig();
    r.mouse.setEnabled(true);
    r.capture();
    r.move(4, 4);
    r.element.fire("pointerdown", { pointerType: "mouse", button: 0 });
    r.element.fire("pointerup", { pointerType: "mouse", button: 0 });
    r.element.fire("pointerdown", { pointerType: "mouse", button: 2 });
    r.element.fire("pointerup", { pointerType: "mouse", button: 2 });
    expect(r.sent).toEqual([
      { kind: "pointer-relative", dx: 4, dy: 4 },
      { kind: "pointer-relative", dx: 0, dy: 0, button: "left", down: true },
      { kind: "pointer-relative", dx: 0, dy: 0, button: "left", down: false },
      { kind: "pointer-relative", dx: 0, dy: 0, button: "right", down: true },
      { kind: "pointer-relative", dx: 0, dy: 0, button: "right", down: false },
    ]);
  });

  test("the side buttons send nothing", () => {
    const r = rig();
    r.mouse.setEnabled(true);
    r.capture();
    r.element.fire("pointerdown", { pointerType: "mouse", button: 3 });
    r.element.fire("pointerdown", { pointerType: "mouse", button: 4 });
    expect(r.sent).toEqual([]);
  });

  test("the wheel is sent as a bounded scroll step", () => {
    const r = rig();
    r.mouse.setEnabled(true);
    r.capture();
    const wheel = r.element.fire("wheel", { deltaX: 0, deltaY: 100, deltaMode: 0 });
    expect(wheel.prevented).toBe(true);
    expect(r.sent).toEqual([{ kind: "scroll", dx: 0, dy: -1 }]);
  });
});

describe("release", () => {
  const holdAndMove = (r: ReturnType<typeof rig>) => {
    r.mouse.setEnabled(true);
    r.capture();
    r.move(6, 6);
    r.element.fire("pointerdown", { pointerType: "mouse", button: 0 });
    r.sent.length = 0;
    r.move(2, 3);
  };
  const expectReleased = (r: ReturnType<typeof rig>, reason: string) => {
    // Pending movement is delivered, then the held button is lifted, and the lock is given up.
    expect(r.sent).toEqual([
      { kind: "pointer-relative", dx: 2, dy: 3 },
      { kind: "pointer-relative", dx: 0, dy: 0, button: "left", down: false },
    ]);
    expect(r.mouse.isCaptured()).toBe(false);
    expect(last(r.states)).toMatchObject({ captured: false, releasedBy: reason });
  };

  test("Esc, or the browser taking the lock back", () => {
    const r = rig();
    holdAndMove(r);
    r.doc.pointerLockElement = null;
    r.doc.fire("pointerlockchange");
    expectReleased(r, "browser");
  });

  test("the release shortcut, which the host never sees", () => {
    const r = rig();
    holdAndMove(r);
    const key = r.doc.fire("keydown", {
      code: "KeyM",
      ctrlKey: true,
      altKey: true,
      shiftKey: true,
    });
    expect(key.stopped).toBe(true);
    expect(key.prevented).toBe(true);
    expectReleased(r, "shortcut");
    expect(r.doc.exitPointerLock).toHaveBeenCalled();
  });

  test("another key combination does nothing", () => {
    const r = rig();
    r.mouse.setEnabled(true);
    r.capture();
    r.doc.fire("keydown", { code: "KeyM", ctrlKey: true });
    expect(r.mouse.isCaptured()).toBe(true);
  });

  test("window blur", () => {
    const r = rig();
    holdAndMove(r);
    r.win.fire("blur");
    expectReleased(r, "blur");
  });

  test("the page being hidden", () => {
    const r = rig();
    holdAndMove(r);
    r.doc.hidden = true;
    r.doc.fire("visibilitychange");
    expectReleased(r, "hidden");
  });

  test("view-only, a lost lease or a dropped connection: the session stops being active", () => {
    const r = rig();
    holdAndMove(r);
    r.active.value = false;
    // The very next event notices, without waiting for a timer.
    r.move(1, 1);
    expect(r.mouse.isCaptured()).toBe(false);
    expect(last(r.states)).toMatchObject({ captured: false, releasedBy: "inactive" });
    expect(r.sent.at(-1)).toEqual({
      kind: "pointer-relative",
      dx: 0,
      dy: 0,
      button: "left",
      down: false,
    });
  });

  test("a click after control ended releases instead of reaching the host", () => {
    const r = rig();
    r.mouse.setEnabled(true);
    r.capture();
    r.active.value = false;
    r.element.fire("pointerdown", { pointerType: "mouse", button: 0 });
    expect(r.mouse.isCaptured()).toBe(false);
    expect(r.sent).toEqual([]);
  });

  test("turning the option off", () => {
    const r = rig();
    holdAndMove(r);
    r.mouse.setEnabled(false);
    expectReleased(r, "disabled");
    // Off means an ordinary click again.
    expect(r.element.fire("pointerdown", { pointerType: "mouse", button: 0 }).stopped).toBe(false);
  });

  test("detaching removes every listener and gives the lock back", () => {
    const r = rig();
    holdAndMove(r);
    r.mouse.detach();
    expectReleased(r, "detached");
    expect(r.element.count()).toBe(0);
    expect(r.doc.count()).toBe(0);
    expect(r.win.count()).toBe(0);
  });

  test("a throwing send never leaves the lock held", () => {
    const element = Object.assign(new Target(), { requestPointerLock: vi.fn() });
    const doc = Object.assign(new Target(), {
      pointerLockElement: element as unknown,
      hidden: false,
      exitPointerLock: vi.fn(),
    });
    const mouse = attachCapturedMouse({
      element,
      document: doc,
      window: new Target(),
      send: () => {
        throw new Error("route closed");
      },
      active: () => true,
      scale: () => ({ x: 1, y: 1 }),
      setInterval: () => 1,
      clearInterval: () => undefined,
    });
    mouse.setEnabled(true);
    doc.fire("pointerlockchange");
    element.fire("pointerdown", { pointerType: "mouse", button: 0 });
    expect(() => mouse.release("user")).not.toThrow();
    expect(mouse.isCaptured()).toBe(false);
    expect(doc.exitPointerLock).toHaveBeenCalled();
  });
});
