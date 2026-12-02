import { describe, expect, it } from "vitest";
import { frameDesktopRegion } from "./frame";

describe("desktop region framing", () => {
  const viewport = { width: 800, height: 600 };
  it("centers a canvas and restores the whole image", () => {
    expect(
      frameDesktopRegion({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 }, viewport, viewport),
    ).toEqual({ scale: 2, x: 0, y: 0 });
    expect(frameDesktopRegion({ x: 0, y: 0, width: 1, height: 1 }, viewport, viewport)).toEqual({
      scale: 1,
      x: 0,
      y: 0,
    });
  });
  it("keeps edge regions in bounds and caps magnification", () => {
    expect(
      frameDesktopRegion({ x: 0.95, y: 0.95, width: 0.05, height: 0.05 }, viewport, viewport),
    ).toEqual({ scale: 4, x: -1200, y: -900 });
  });
  it("accounts for letterboxing, screen DPI and Fill", () => {
    const region = { x: 0, y: 0, width: 0.5, height: 0.5 };
    const source = { width: 3200, height: 1200 };
    expect(frameDesktopRegion(region, viewport, source)).toEqual({ scale: 2, x: 400, y: 0 });
    expect(frameDesktopRegion(region, viewport, source, "cover")).toEqual({
      scale: 1,
      x: 400,
      y: 0,
    });
    expect(frameDesktopRegion(region, viewport, { width: 1600, height: 600 })).toEqual(
      frameDesktopRegion(region, viewport, source),
    );
  });
  it("does not claim success without dimensions", () => {
    expect(
      frameDesktopRegion({ x: 0, y: 0, width: 1, height: 1 }, viewport, { width: 0, height: 0 }),
    ).toBeNull();
  });
});
