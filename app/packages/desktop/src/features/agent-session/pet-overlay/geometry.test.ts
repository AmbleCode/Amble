import { describe, expect, it } from "vitest";
import {
  clampRectToArea,
  overlayClickThroughSupported,
  readRect,
  resolveOverlayBounds,
  shouldPopInOnOverlayClosed,
} from "./geometry.js";

const primary = { workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const second = { workArea: { x: 1920, y: 0, width: 1280, height: 1000 } };

describe("readRect", () => {
  it("accepts finite rectangles and rejects everything else", () => {
    expect(readRect({ x: 1, y: 2, width: 3, height: 4 })).toEqual({
      x: 1,
      y: 2,
      width: 3,
      height: 4,
    });
    expect(readRect(null)).toBeNull();
    expect(readRect("x")).toBeNull();
    expect(readRect({ x: 1, y: 2, width: Number.NaN, height: 4 })).toBeNull();
    expect(readRect({ x: 1, y: 2, width: 3 })).toBeNull();
    expect(readRect({ x: "1", y: 2, width: 3, height: 4 })).toBeNull();
    expect(readRect({ x: Infinity, y: 2, width: 3, height: 4 })).toBeNull();
  });
});

describe("clampRectToArea", () => {
  it("keeps the whole rectangle inside the area", () => {
    expect(
      clampRectToArea({ x: 1900, y: 1000, width: 200, height: 200 }, primary.workArea),
    ).toEqual({
      x: 1720,
      y: 840,
      width: 200,
      height: 200,
    });
    expect(
      clampRectToArea({ x: -50, y: -50, width: 200, height: 200 }, primary.workArea),
    ).toMatchObject({
      x: 0,
      y: 0,
    });
  });
  it("caps the size to the area and never below the minimum", () => {
    const big = clampRectToArea({ x: 0, y: 0, width: 5000, height: 5000 }, primary.workArea);
    expect(big.width).toBeLessThanOrEqual(1200);
    expect(big.height).toBeLessThanOrEqual(1040);
    const tiny = clampRectToArea({ x: 0, y: 0, width: 1, height: 1 }, primary.workArea);
    expect(tiny.width).toBe(80);
    expect(tiny.height).toBe(80);
  });
});

describe("resolveOverlayBounds", () => {
  it("rejects garbage", () => {
    expect(resolveOverlayBounds({ x: "a" }, [primary], null)).toBeNull();
    expect(resolveOverlayBounds(undefined, [primary], null)).toBeNull();
  });
  it("clamps onto the display it overlaps most", () => {
    const onSecond = resolveOverlayBounds(
      { x: 3100, y: 900, width: 300, height: 300 },
      [primary, second],
      null,
    )!;
    expect(onSecond.x + onSecond.width).toBeLessThanOrEqual(3200);
    expect(onSecond.x).toBeGreaterThanOrEqual(1920);
    expect(onSecond.y + onSecond.height).toBeLessThanOrEqual(1000);
  });
  it("re-homes a window saved on an unplugged monitor to the display the app is on", () => {
    const lost = { x: 5000, y: 100, width: 200, height: 200 };
    const anchor = { x: 100, y: 100, width: 800, height: 600 };
    const bounds = resolveOverlayBounds(lost, [primary], anchor)!;
    expect(bounds).toEqual({ x: 860, y: 420, width: 200, height: 200 });
    const onSecondApp = resolveOverlayBounds(lost, [primary, second], {
      x: 2000,
      y: 100,
      width: 800,
      height: 600,
    })!;
    expect(onSecondApp.x).toBeGreaterThanOrEqual(1920);
  });
  it("falls back to the first display when the anchor is unknown", () => {
    const bounds = resolveOverlayBounds(
      { x: 9000, y: 9000, width: 200, height: 200 },
      [primary, second],
      null,
    )!;
    expect(bounds.x).toBeLessThan(1920);
  });
  it("uses the request unchanged when there are no displays to check against", () => {
    const rect = { x: 5, y: 6, width: 100, height: 100 };
    expect(resolveOverlayBounds(rect, [], null)).toEqual(rect);
  });
});

describe("platform and quit rules", () => {
  it("allows click-through except on Linux", () => {
    expect(overlayClickThroughSupported("darwin")).toBe(true);
    expect(overlayClickThroughSupported("win32")).toBe(true);
    expect(overlayClickThroughSupported("linux")).toBe(false);
  });
  it("pops the pet back in unless the app is quitting or its window is gone", () => {
    expect(shouldPopInOnOverlayClosed({ appQuitting: false, originAlive: true })).toBe(true);
    expect(shouldPopInOnOverlayClosed({ appQuitting: true, originAlive: true })).toBe(false);
    expect(shouldPopInOnOverlayClosed({ appQuitting: false, originAlive: false })).toBe(false);
  });
});
