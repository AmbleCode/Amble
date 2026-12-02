import { describe, expect, it } from "vitest";
import { zoomAroundPoint } from "./zoom";

describe("desktop viewport zoom", () => {
  const size = { width: 400, height: 200 };

  it("keeps the gesture point fixed and bounds the viewport", () => {
    expect(zoomAroundPoint({ scale: 1, x: 0, y: 0 }, 2, { x: 100, y: 50 }, size)).toEqual({
      scale: 2,
      x: -100,
      y: -50,
    });
    expect(zoomAroundPoint({ scale: 2, x: -100, y: -50 }, 1, { x: 100, y: 50 }, size)).toEqual({
      scale: 1,
      x: 0,
      y: 0,
    });
    expect(zoomAroundPoint({ scale: 1, x: 0, y: 0 }, 9, { x: 999, y: 999 }, size)).toEqual({
      scale: 4,
      x: -600,
      y: -300,
    });
  });
});
