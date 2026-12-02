import { describe, expect, it } from "vitest";
import {
  clampCropRect,
  fitCropSize,
  fullCropRect,
  MIN_CROP_SIZE,
  normalizeDragRect,
  scaleCropRect,
} from "./screenshot-crop";

describe("normalizeDragRect", () => {
  it("builds a positive rect for any drag direction", () => {
    expect(normalizeDragRect({ x: 10, y: 20 }, { x: 90, y: 120 })).toEqual({
      x: 10,
      y: 20,
      width: 80,
      height: 100,
    });
    expect(normalizeDragRect({ x: 90, y: 120 }, { x: 10, y: 20 })).toEqual({
      x: 10,
      y: 20,
      width: 80,
      height: 100,
    });
  });
});

describe("clampCropRect", () => {
  const bounds = { width: 200, height: 100 };
  it("keeps a rect inside its bounds", () => {
    expect(clampCropRect({ x: 180, y: 90, width: 50, height: 50 }, bounds)).toEqual({
      x: 150,
      y: 50,
      width: 50,
      height: 50,
    });
  });
  it("grows a sliver to the minimum size", () => {
    expect(clampCropRect({ x: 0, y: 0, width: 2, height: 3 }, bounds)).toEqual({
      x: 0,
      y: 0,
      width: MIN_CROP_SIZE,
      height: MIN_CROP_SIZE,
    });
  });
  it("never exceeds a bounds smaller than the minimum", () => {
    expect(clampCropRect({ x: 0, y: 0, width: 0, height: 0 }, { width: 5, height: 5 })).toEqual({
      x: 0,
      y: 0,
      width: 5,
      height: 5,
    });
  });
});

describe("scaleCropRect", () => {
  it("maps a displayed selection to source pixels", () => {
    expect(
      scaleCropRect(
        { x: 10, y: 10, width: 100, height: 50 },
        { width: 200, height: 100 },
        {
          width: 400,
          height: 200,
        },
      ),
    ).toEqual({ x: 20, y: 20, width: 200, height: 100 });
  });
});

describe("fullCropRect", () => {
  it("covers the whole image", () => {
    expect(fullCropRect({ width: 120, height: 80 })).toEqual({
      x: 0,
      y: 0,
      width: 120,
      height: 80,
    });
  });
});

describe("fitCropSize", () => {
  it("preserves aspect ratio inside the container", () => {
    expect(fitCropSize({ width: 400, height: 200 }, { width: 200, height: 200 })).toEqual({
      width: 200,
      height: 100,
    });
  });
  it("returns zero for an empty container", () => {
    expect(fitCropSize({ width: 400, height: 200 }, { width: 0, height: 0 })).toEqual({
      width: 0,
      height: 0,
    });
  });
});
