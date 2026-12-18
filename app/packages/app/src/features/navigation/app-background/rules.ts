// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/shared/backgroundRules.ts at snapshot fdc72271.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: only the scale-down and the picture-area sampling; no file type, size or
// pixel limits.
import { GROUND_HEX, parseHex, type Hex } from "./contrast";

/** The size the stored copy is kept at: scaled down to the longest side, never up. */
export function fitWithin(
  width: number,
  height: number,
  longSide: number,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= longSide) return { width, height };
  const scale = longSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

const AREAS = 12;

/**
 * The brightest and the darkest area of a picture, as "#RRGGBB": the picture is cut into a 12 by
 * 12 grid and each cell averaged, so one speck doesn't stand for an area. `bitmap` is BGRA bytes,
 * premultiplied by alpha; a see-through pixel is laid over the app's ground in the mode where the
 * area matters, so transparent areas aren't taken for black.
 */
export function pictureAreas(
  bitmap: Uint8Array,
  width: number,
  height: number,
): { bright: Hex; dark: Hex } {
  // Per cell: premultiplied r, g, b, the alpha total and the pixel count.
  const sums = Array.from({ length: AREAS * AREAS }, () => [0, 0, 0, 0, 0]);
  for (let y = 0; y < height; y++) {
    const row = Math.min(AREAS - 1, Math.floor((y * AREAS) / height));
    for (let x = 0; x < width; x++) {
      const cell = sums[row * AREAS + Math.min(AREAS - 1, Math.floor((x * AREAS) / width))];
      const i = (y * width + x) * 4;
      cell[0] += bitmap[i + 2] ?? 0;
      cell[1] += bitmap[i + 1] ?? 0;
      cell[2] += bitmap[i] ?? 0;
      cell[3] += bitmap[i + 3] ?? 255;
      cell[4]++;
    }
  }
  const linear = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const filled = sums.filter((cell) => cell[4] > 0);
  if (filled.length === 0) return { bright: "#808080", dark: "#808080" };
  const averageOver = (ground: readonly number[]) =>
    filled.map((cell) => {
      const n = cell[4];
      const clear = (n * 255 - cell[3]) / 255;
      const rgb = [0, 1, 2].map((k) => (cell[k] + ground[k] * clear) / n);
      return {
        rgb,
        light: 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]),
      };
    });
  const asHex = (color: readonly number[]): Hex =>
    `#${color
      .map((v) =>
        Math.round(Math.min(255, Math.max(0, v)))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  const ground = (mode: "dark" | "light") => parseHex(GROUND_HEX[mode]).map((v) => v * 255);
  const brightest = averageOver(ground("dark")).reduce((a, b) => (b.light > a.light ? b : a));
  const darkest = averageOver(ground("light")).reduce((a, b) => (b.light < a.light ? b : a));
  return { bright: asHex(brightest.rgb), dark: asHex(darkest.rgb) };
}
