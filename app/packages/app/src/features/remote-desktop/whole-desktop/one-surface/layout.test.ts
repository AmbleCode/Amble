import { describe, expect, it } from "vitest";
import { SURFACE_ROWS, surfaceKeyAt } from "./layout";

const size = { width: 400, height: SURFACE_ROWS.length * 40 };

describe("one-surface keyboard layout", () => {
  it("has every letter and digit exactly once", () => {
    const ids = SURFACE_ROWS.flat().map((key) => key.control.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const char of "abcdefghijklmnopqrstuvwxyz0123456789")
      expect(ids).toContain(`surface-key-${char}`);
  });

  it("finds the key under a point, row by row", () => {
    // Row 2 is q w e r t y u i o p, ten equal keys of 40 px.
    expect(surfaceKeyAt(SURFACE_ROWS, size, { x: 5, y: 2.5 * 40 })?.control.id).toBe(
      "surface-key-q",
    );
    expect(surfaceKeyAt(SURFACE_ROWS, size, { x: 395, y: 2.5 * 40 })?.control.id).toBe(
      "surface-key-p",
    );
    expect(surfaceKeyAt(SURFACE_ROWS, size, { x: 200, y: 5.5 * 40 })?.control.id).toBe(
      "surface-key-space",
    );
  });

  it("finds nothing outside the surface or before it is measured", () => {
    expect(surfaceKeyAt(SURFACE_ROWS, size, { x: -1, y: 10 })).toBeNull();
    expect(surfaceKeyAt(SURFACE_ROWS, size, { x: 10, y: size.height })).toBeNull();
    expect(surfaceKeyAt(SURFACE_ROWS, { width: 0, height: 0 }, { x: 0, y: 0 })).toBeNull();
  });
});
