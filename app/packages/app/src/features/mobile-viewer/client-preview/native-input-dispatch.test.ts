import { describe, expect, test } from "vitest";
import {
  NATIVE_MAX_TEXT,
  NATIVE_TAP_SLOP_PX,
  nativeDragDistance,
  nativeFramePoint,
  nativeGestureInputs,
  nativeKeyIntent,
  nativeSwipeInput,
  nativeTapInputs,
  nativeTextRefusal,
  nativeWheelInput,
  type NativeKeyEventLike,
} from "./native-input-dispatch";

/** A 200x400 target letterboxed into a 500x500 box leaves vertical margins. */
const FRAME = { width: 200, height: 400 };
const BOX = { left: 0, top: 0, width: 500, height: 500 };
/** scale = min(500/200, 500/400) = 1.25, so the frame is 250x500 centred. */
const FRAME_LEFT = 125;
const FRAME_TOP = 0;

function keyEvent(key: string, overrides: Partial<NativeKeyEventLike> = {}): NativeKeyEventLike {
  return {
    key,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    isComposing: false,
    ...overrides,
  };
}

describe("nativeFramePoint", () => {
  test("maps the centre of the frame to the centre of the target", () => {
    expect(nativeFramePoint(BOX, FRAME, 250, 250)).toEqual({ x: 100, y: 200 });
  });

  test("maps the frame's top-left corner to the target's origin", () => {
    expect(nativeFramePoint(BOX, FRAME, FRAME_LEFT, FRAME_TOP)).toEqual({ x: 0, y: 0 });
  });

  test("returns the last addressable pixel instead of the frame's edge", () => {
    expect(nativeFramePoint(BOX, FRAME, FRAME_LEFT + 249.9, FRAME_TOP + 499.9)).toEqual({
      x: 199,
      y: 399,
    });
  });

  test("claims no pixel from the letterbox margin the panel owns", () => {
    expect(nativeFramePoint(BOX, FRAME, 10, 10)).toBeNull();
    expect(nativeFramePoint(BOX, FRAME, 10, 250)).toBeNull();
    expect(nativeFramePoint(BOX, FRAME, 250, 499.9)).toEqual({ x: 100, y: 399 });
    // The frame spans x in [125, 375); 374.9 is its last addressable column.
    expect(nativeFramePoint(BOX, FRAME, 374.9, 250)).toEqual({ x: 199, y: 200 });
    expect(nativeFramePoint(BOX, FRAME, 375, 250)).toBeNull();
  });

  test("offsets by the viewport's own position in the window", () => {
    expect(nativeFramePoint({ ...BOX, left: 1000, top: 40 }, FRAME, 1250, 290)).toEqual({
      x: 100,
      y: 200,
    });
    expect(nativeFramePoint({ ...BOX, left: 1000, top: 40 }, FRAME, 1000, 40)).toBeNull();
  });

  test("refuses a degenerate box, frame or non-finite point", () => {
    expect(nativeFramePoint(BOX, { width: 0, height: 400 }, 250, 250)).toBeNull();
    expect(nativeFramePoint(BOX, { width: 200, height: 9999 }, 250, 250)).toBeNull();
    expect(nativeFramePoint({ ...BOX, width: 0 }, FRAME, 250, 250)).toBeNull();
    expect(nativeFramePoint(BOX, FRAME, Number.NaN, 250)).toBeNull();
    expect(nativeFramePoint(BOX, FRAME, 250, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("tap and gesture inputs", () => {
  test("a tap is one pointer's down and up at the same target pixel", () => {
    expect(nativeTapInputs({ x: 12, y: 34 })).toEqual([
      { kind: "touch", action: "down", pointerId: 0, x: 12, y: 34 },
      { kind: "touch", action: "up", pointerId: 0, x: 12, y: 34 },
    ]);
  });

  test("a press that stayed inside the target's slop is a tap at the release point", () => {
    const inputs = nativeGestureInputs({ x: 100, y: 100 }, { x: 103, y: 104 }, 400);
    expect(inputs).toHaveLength(2);
    expect(inputs[0]).toEqual({ kind: "touch", action: "down", pointerId: 0, x: 100, y: 100 });
    expect(inputs[1]).toEqual({ kind: "touch", action: "up", pointerId: 0, x: 103, y: 104 });
  });

  test("a drag that left the slop becomes one swipe from press to release", () => {
    const inputs = nativeGestureInputs({ x: 100, y: 300 }, { x: 100, y: 100 }, 250);
    expect(inputs).toEqual([
      { kind: "swipe", x1: 100, y1: 300, x2: 100, y2: 100, durationMs: 250 },
    ]);
  });

  test("a drag exactly at the slop is a swipe, matching the host threshold", () => {
    const inputs = nativeGestureInputs({ x: 0, y: 0 }, { x: NATIVE_TAP_SLOP_PX, y: 0 }, 250);
    expect(inputs[0]?.kind).toBe("swipe");
  });

  test("a gesture duration is bounded to the contract's range", () => {
    expect(nativeSwipeInput({ x: 1, y: 1 }, { x: 2, y: 2 }, 0).durationMs).toBe(1);
    expect(nativeSwipeInput({ x: 1, y: 1 }, { x: 2, y: 2 }, -5).durationMs).toBe(1);
    expect(nativeSwipeInput({ x: 1, y: 1 }, { x: 2, y: 2 }, 10_000_000).durationMs).toBe(30_000);
    expect(nativeSwipeInput({ x: 1, y: 1 }, { x: 2, y: 2 }, Number.NaN).durationMs).toBe(1);
  });

  test("distance is measured on the target grid, not in CSS pixels", () => {
    expect(nativeDragDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
});

describe("nativeWheelInput", () => {
  test("scrolls down by dragging the device downward", () => {
    const result = nativeWheelInput(BOX, FRAME, 0, 120, false);
    expect(result?.input.kind).toBe("swipe");
    if (result?.input.kind !== "swipe") throw new Error("expected a swipe");
    expect(result.input.y2).toBeGreaterThan(result.input.y1);
    expect(result.input.x1).toBe(result.input.x2);
  });

  test("scrolls up by dragging the device upward", () => {
    const result = nativeWheelInput(BOX, FRAME, 0, -120, false);
    if (result?.input.kind !== "swipe") throw new Error("expected a swipe");
    expect(result.input.y2).toBeLessThan(result.input.y1);
  });

  test("uses the dominant axis for a diagonal scroll", () => {
    const horizontal = nativeWheelInput(BOX, FRAME, 300, 40, false);
    if (horizontal?.input.kind !== "swipe") throw new Error("expected a swipe");
    expect(horizontal.input.x2).toBeGreaterThan(horizontal.input.x1);
    expect(horizontal.input.y1).toBe(horizontal.input.y2);
  });

  test("leaves a pinch gesture to the host window", () => {
    expect(nativeWheelInput(BOX, FRAME, 0, 240, true)).toBeNull();
  });

  test("ignores a stray trackpad pixel and a non-finite delta", () => {
    expect(nativeWheelInput(BOX, FRAME, 0, 3, false)).toBeNull();
    expect(nativeWheelInput(BOX, FRAME, 0, Number.NaN, false)).toBeNull();
  });

  test("produces no gesture when the frame would be too small to scroll", () => {
    expect(nativeWheelInput(BOX, { width: 4, height: 4 }, 0, 240, false)).toBeNull();
  });
});

describe("nativeKeyIntent", () => {
  test.each(["a", "Z", "7", " ", "é", "€"])("sends the printable key %j as text", (value) => {
    expect(nativeKeyIntent(keyEvent(value))).toEqual({ outcome: "text", text: value });
  });

  test("keeps Shift as text so a held Shift is not reported as a problem", () => {
    expect(nativeKeyIntent(keyEvent("A", { shiftKey: true }))).toEqual({
      outcome: "text",
      text: "A",
    });
  });

  test.each([
    ["Enter", "\n"],
    ["Backspace", "\b"],
    ["Tab", "\t"],
    ["ArrowUp", "\uF700"],
    ["ArrowDown", "\uF701"],
    ["ArrowLeft", "\uF702"],
    ["ArrowRight", "\uF703"],
  ])("sends the editing key %s", (key, text) => {
    expect(nativeKeyIntent(keyEvent(key))).toEqual({ outcome: "text", text });
  });

  test.each(["Escape", "Delete", "Home", "End", "PageUp", "PageDown", "F5"])(
    "refuses %j by name because the host has no key operation",
    (value) => {
      expect(nativeKeyIntent(keyEvent(value))).toEqual({ outcome: "unsupported", key: value });
    },
  );

  test.each(["Shift", "Control", "Alt", "Meta", "CapsLock", "Dead", "Unidentified"])(
    "ignores the chord component %j",
    (value) => {
      expect(nativeKeyIntent(keyEvent(value))).toEqual({ outcome: "ignored" });
    },
  );

  test("leaves Shift+Tab to move focus out of the preview", () => {
    expect(nativeKeyIntent(keyEvent("Tab", { shiftKey: true }))).toEqual({ outcome: "ignored" });
  });

  test("sends a symbol typed with AltGr, which Windows reports as Control and Alt", () => {
    const event = keyEvent("@", { altGraph: true, ctrlKey: true, altKey: true });
    expect(nativeKeyIntent(event)).toEqual({ outcome: "text", text: "@" });
  });

  test("never steals Amble's own commands or browser shortcuts", () => {
    expect(nativeKeyIntent(keyEvent("r", { metaKey: true }))).toEqual({ outcome: "ignored" });
    expect(nativeKeyIntent(keyEvent("w", { metaKey: true }))).toEqual({ outcome: "ignored" });
    expect(nativeKeyIntent(keyEvent("Tab", { ctrlKey: true }))).toEqual({ outcome: "ignored" });
    expect(nativeKeyIntent(keyEvent("r", { ctrlKey: true }))).toEqual({ outcome: "ignored" });
    expect(nativeKeyIntent(keyEvent("ArrowLeft", { altKey: true }))).toEqual({
      outcome: "ignored",
    });
    expect(nativeKeyIntent(keyEvent("a", { altKey: true }))).toEqual({ outcome: "ignored" });
  });

  test("leaves an IME composition to the IME that owns it", () => {
    expect(nativeKeyIntent(keyEvent("あ", { isComposing: true }))).toEqual({ outcome: "ignored" });
  });

  test("ignores an empty key name", () => {
    expect(nativeKeyIntent(keyEvent(""))).toEqual({ outcome: "ignored" });
  });
});

describe("nativeTextRefusal", () => {
  test("rejects text the host would refuse before any dispatch", () => {
    expect(nativeTextRefusal("")).toBe("empty");
    expect(nativeTextRefusal("a")).toBeNull();
    expect(nativeTextRefusal("x".repeat(NATIVE_MAX_TEXT))).toBeNull();
    expect(nativeTextRefusal("x".repeat(NATIVE_MAX_TEXT + 1))).toBe("too-long");
  });

  test("accepts UTF-8 text that fits and refuses malformed Unicode before dispatch", () => {
    for (const text of ["你好世界", "café", "e\u0301", "👩🏽‍💻", "A\uF700B"])
      expect(nativeTextRefusal(text)).toBeNull();
    expect(nativeTextRefusal("你".repeat(NATIVE_MAX_TEXT))).toBeNull();
    expect(nativeTextRefusal("你".repeat(NATIVE_MAX_TEXT + 1))).toBe("too-long");
    expect(nativeTextRefusal("broken \ud800 text")).toBe("invalid");
  });
});

test("a still press held long enough is sent as a press and hold, not a tap", () => {
  expect(nativeGestureInputs({ x: 100, y: 100 }, { x: 102, y: 101 }, 900)).toEqual([
    { kind: "swipe", x1: 100, y1: 100, x2: 100, y2: 100, durationMs: 900 },
  ]);
});

test("a wheel notch still scrolls when the device is far larger than its picture", () => {
  const box = { left: 320, top: 154, width: 880, height: 522 };
  const scrolled = nativeWheelInput(box, { width: 1170, height: 2532 }, 0, 300, false);
  expect(scrolled?.input).toMatchObject({ kind: "swipe" });
});
