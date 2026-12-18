// Test cases adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// test/backgroundRules.test.ts at snapshot fdc72271.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: only the scale-down and picture-area cases; Amble has no file type, size or
// pixel limits to test.
import { describe, expect, it } from "vitest";
import { fitWithin, pictureAreas } from "./rules";

describe("the stored copy", () => {
  it("scales a large picture down to the longest side, and never up", () => {
    expect(fitWithin(5120, 2880, 2560)).toEqual({ width: 2560, height: 1440 });
    expect(fitWithin(2880, 5120, 2560)).toEqual({ width: 1440, height: 2560 });
    expect(fitWithin(800, 600, 2560)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(100000, 1, 2560)).toEqual({ width: 2560, height: 1 });
  });
});

describe("the brightest and darkest area of a picture", () => {
  const bgra = (
    width: number,
    height: number,
    color: (x: number, y: number) => [number, number, number],
  ) => {
    const out = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const [r, g, b] = color(x, y);
        out.set([b, g, r, 255], (y * width + x) * 4);
      }
    return out;
  };

  it("finds the light and the dark half of a picture", () => {
    const areas = pictureAreas(
      bgra(48, 24, (x) => (x < 24 ? [250, 240, 230] : [10, 20, 30])),
      48,
      24,
    );
    expect(areas).toEqual({ bright: "#faf0e6", dark: "#0a141e" });
  });

  it("does not let one bright speck stand for an area", () => {
    const areas = pictureAreas(
      bgra(240, 240, (x, y) => (x === 5 && y === 5 ? [255, 255, 255] : [40, 40, 40])),
      240,
      240,
    );
    expect(areas.bright).not.toBe("#ffffff");
    expect(areas.bright.slice(1, 3)).toMatch(/^(28|29|2a|2b)$/);
  });

  it("answers a grey for a picture with no pixels", () => {
    expect(pictureAreas(new Uint8Array(), 0, 0)).toEqual({ bright: "#808080", dark: "#808080" });
  });

  const premultiplied = (
    width: number,
    height: number,
    pixel: [number, number, number, number],
  ) => {
    const out = new Uint8Array(width * height * 4);
    const [r, g, b, a] = pixel;
    for (let i = 0; i < width * height; i++)
      out.set(
        [Math.round((b * a) / 255), Math.round((g * a) / 255), Math.round((r * a) / 255), a],
        i * 4,
      );
    return out;
  };

  it("lays a see-through area over the app's ground, where it matters, rather than counting it as black", () => {
    const clear = pictureAreas(premultiplied(24, 24, [0, 0, 0, 0]), 24, 24);
    expect(clear.bright).toBe("#141618");
    expect(clear.dark).toBe("#ffffff");
  });

  it("weights a half see-through area by its alpha", () => {
    const half = pictureAreas(premultiplied(24, 24, [255, 255, 255, 128]), 24, 24);
    expect(parseInt(half.bright.slice(1, 3), 16)).toBeGreaterThan(120);
    expect(parseInt(half.bright.slice(1, 3), 16)).toBeLessThan(145);
    expect(parseInt(half.dark.slice(1, 3), 16)).toBeGreaterThan(245);
  });
});
