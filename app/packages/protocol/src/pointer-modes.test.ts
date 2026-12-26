import { describe, expect, test } from "vitest";
import {
  hostSupportsPointerMode,
  isPointerMotionEvent,
  pointerModeOfEvent,
  POINTER_PRESSURE_MAX,
  POINTER_RELATIVE_MAX_DELTA,
  StreamHostCapabilitiesSchema,
  StreamInputEventSchema,
  TOUCH_MAX_CONTACTS,
} from "./remote-desktop.js";
import { StreamDesktopAvailabilitySchema } from "./whole-desktop.js";

const accepts = (event: unknown) => StreamInputEventSchema.safeParse(event).success;

describe("relative pointer event", () => {
  test("carries bounded movement and an optional button change", () => {
    expect(accepts({ kind: "pointer-relative", dx: 5, dy: -7 })).toBe(true);
    expect(accepts({ kind: "pointer-relative", dx: 0, dy: 0, button: "right", down: true })).toBe(
      true,
    );
    expect(
      accepts({
        kind: "pointer-relative",
        dx: POINTER_RELATIVE_MAX_DELTA,
        dy: -POINTER_RELATIVE_MAX_DELTA,
      }),
    ).toBe(true);
  });

  test("refuses out-of-range, fractional, non-numeric values", () => {
    for (const bad of [
      { kind: "pointer-relative", dx: POINTER_RELATIVE_MAX_DELTA + 1, dy: 0 },
      { kind: "pointer-relative", dx: 0, dy: -POINTER_RELATIVE_MAX_DELTA - 1 },
      { kind: "pointer-relative", dx: 1.5, dy: 0 },
      { kind: "pointer-relative", dx: Number.NaN, dy: 0 },
      { kind: "pointer-relative", dx: "1", dy: 0 },
      { kind: "pointer-relative", dx: 0 },
      { kind: "pointer-relative", dx: 0, dy: 0, button: "back" },
    ])
      expect(accepts(bad)).toBe(false);
  });
});

describe("newer peers", () => {
  test("a field this version does not know is dropped, not refused", () => {
    const parsed = StreamInputEventSchema.parse({ kind: "pointer-relative", dx: 1, dy: 2, x: 9 });
    expect(parsed).toEqual({ kind: "pointer-relative", dx: 1, dy: 2 });
    expect(
      accepts({ kind: "touch", phase: "down", id: 0, x: 1, y: 1, space: "normalized", tiltX: 1 }),
    ).toBe(true);
  });
});

describe("pen event", () => {
  const pen = { kind: "pen", phase: "down", x: 10, y: 20, space: "normalized" };

  test("accepts every phase with pressure, tilt, barrel and eraser", () => {
    for (const phase of ["hover", "down", "move", "up", "leave", "cancel"])
      expect(accepts({ ...pen, phase })).toBe(true);
    expect(
      accepts({
        ...pen,
        pressure: POINTER_PRESSURE_MAX,
        tiltX: -90,
        tiltY: 90,
        barrel: true,
        eraser: false,
      }),
    ).toBe(true);
  });

  test("is always normalized and strictly bounded", () => {
    for (const bad of [
      { ...pen, space: "screen" },
      { ...pen, space: undefined },
      { ...pen, phase: "tap" },
      { ...pen, x: -1 },
      { ...pen, y: 16385 },
      { ...pen, pressure: POINTER_PRESSURE_MAX + 1 },
      { ...pen, pressure: -1 },
      { ...pen, tiltX: 91 },
      { ...pen, tiltY: -91 },
      { ...pen, barrel: "yes" },
    ])
      expect(accepts(bad)).toBe(false);
  });
});

describe("touch event", () => {
  const touch = { kind: "touch", phase: "down", id: 0, x: 1, y: 2, space: "normalized" };

  test("accepts contacts zero to nine in every phase", () => {
    for (const phase of ["down", "move", "up", "cancel"])
      expect(accepts({ ...touch, phase })).toBe(true);
    expect(accepts({ ...touch, id: TOUCH_MAX_CONTACTS - 1, pressure: 512 })).toBe(true);
  });

  test("refuses a tenth contact id, a bad phase, and screen space", () => {
    for (const bad of [
      { ...touch, id: TOUCH_MAX_CONTACTS },
      { ...touch, id: -1 },
      { ...touch, id: 1.5 },
      { ...touch, phase: "hover" },
      { ...touch, space: "screen" },
      { ...touch, pressure: 2000 },
    ])
      expect(accepts(bad)).toBe(false);
  });
});

describe("pointer modes", () => {
  test("a mode is only used when the host advertised it", () => {
    expect(hostSupportsPointerMode(undefined, "relative")).toBe(false);
    expect(hostSupportsPointerMode([], "pen")).toBe(false);
    expect(hostSupportsPointerMode(["relative"], "relative")).toBe(true);
    expect(hostSupportsPointerMode(["relative"], "touch")).toBe(false);
  });

  test("maps each new event to its mode and leaves the original kinds alone", () => {
    expect(pointerModeOfEvent({ kind: "pointer-relative", dx: 1, dy: 1 })).toBe("relative");
    expect(
      pointerModeOfEvent({ kind: "pen", phase: "hover", x: 0, y: 0, space: "normalized" }),
    ).toBe("pen");
    expect(
      pointerModeOfEvent({ kind: "touch", phase: "down", id: 0, x: 0, y: 0, space: "normalized" }),
    ).toBe("touch");
    expect(pointerModeOfEvent({ kind: "scroll", dx: 0, dy: 1 })).toBeNull();
    expect(pointerModeOfEvent({ kind: "pointer", x: 0, y: 0, space: "normalized" })).toBeNull();
  });

  test("only repeating motion is droppable, never a press, lift or cancel", () => {
    const base = { x: 0, y: 0, space: "normalized" as const };
    expect(isPointerMotionEvent({ kind: "pointer-relative", dx: 1, dy: 0 })).toBe(true);
    expect(isPointerMotionEvent({ kind: "pointer-relative", dx: 0, dy: 0, down: true })).toBe(
      false,
    );
    expect(isPointerMotionEvent({ kind: "pen", phase: "hover", ...base })).toBe(true);
    expect(isPointerMotionEvent({ kind: "pen", phase: "move", ...base })).toBe(true);
    for (const phase of ["down", "up", "leave", "cancel"] as const)
      expect(isPointerMotionEvent({ kind: "pen", phase, ...base })).toBe(false);
    expect(isPointerMotionEvent({ kind: "touch", phase: "move", id: 1, ...base })).toBe(true);
    for (const phase of ["down", "up", "cancel"] as const)
      expect(isPointerMotionEvent({ kind: "touch", phase, id: 1, ...base })).toBe(false);
  });

  test("capability lists are optional, bounded and ignored by peers that predate them", () => {
    expect(StreamHostCapabilitiesSchema.parse({ encoders: ["software"] })).toEqual({
      encoders: ["software"],
    });
    expect(
      StreamHostCapabilitiesSchema.parse({ encoders: ["software"], pointerModes: ["relative"] })
        .pointerModes,
    ).toEqual(["relative"]);
    expect(
      StreamHostCapabilitiesSchema.safeParse({ encoders: ["software"], pointerModes: ["gyro"] })
        .success,
    ).toBe(false);
    const availability = { available: true, protocol: "native", reason: null };
    expect(StreamDesktopAvailabilitySchema.parse(availability)).toEqual(availability);
    expect(
      StreamDesktopAvailabilitySchema.parse({ ...availability, pointerModes: ["pen", "touch"] })
        .pointerModes,
    ).toEqual(["pen", "touch"]);
  });

  test("an older peer's strict parse of its own kinds is unchanged", () => {
    expect(accepts({ kind: "pointer", x: 1, y: 2, space: "normalized" })).toBe(true);
    expect(accepts({ kind: "scroll", dx: 0, dy: 1 })).toBe(true);
    expect(accepts({ kind: "unknown-future-kind" })).toBe(false);
  });
});
