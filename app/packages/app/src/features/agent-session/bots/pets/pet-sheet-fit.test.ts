import { expect, test } from "vitest";
import { fitSheetToArt } from "./pet-sheet-fit";
import { FRAME_H, FRAME_W } from "./pet-sheet";

const COLUMNS = 2;
const ROWS = 2;
const WIDTH = FRAME_W * COLUMNS;
const HEIGHT = FRAME_H * ROWS;

/** A sheet with a solid rectangle of art at the same place in every cell. */
function sheet(art: { x: number; y: number; w: number; h: number } | null) {
  const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  if (!art) return pixels;
  for (let cellY = 0; cellY < ROWS; cellY += 1) {
    for (let cellX = 0; cellX < COLUMNS; cellX += 1) {
      for (let y = 0; y < art.h; y += 1) {
        for (let x = 0; x < art.w; x += 1) {
          const px = cellX * FRAME_W + art.x + x;
          const py = cellY * FRAME_H + art.y + y;
          pixels[(py * WIDTH + px) * 4 + 3] = 255;
        }
      }
    }
  }
  return pixels;
}

test("a small character is zoomed to fill its cell, around where it was drawn", () => {
  // 48x52 of art in the middle of a 192x208 cell: about a quarter of each side.
  const fit = fitSheetToArt(sheet({ x: 72, y: 78, w: 48, h: 52 }), WIDTH, HEIGHT)!;
  expect(fit.srcW).toBeLessThan(FRAME_W / 3);
  expect(fit.srcH).toBeLessThan(FRAME_H / 3);
  expect(fit.srcW / fit.srcH).toBeCloseTo(FRAME_W / FRAME_H, 3);
  // The window contains all of the art.
  expect(fit.srcX).toBeLessThanOrEqual(72);
  expect(fit.srcX + fit.srcW).toBeGreaterThanOrEqual(72 + 48);
  expect(fit.srcY).toBeLessThanOrEqual(78);
  expect(fit.srcY + fit.srcH).toBeGreaterThanOrEqual(78 + 52);
});

test("art near an edge keeps its window inside the cell", () => {
  const fit = fitSheetToArt(sheet({ x: 0, y: 150, w: 40, h: 56 }), WIDTH, HEIGHT)!;
  expect(fit.srcX).toBeGreaterThanOrEqual(0);
  expect(fit.srcY + fit.srcH).toBeLessThanOrEqual(FRAME_H);
  expect(fit.srcX + fit.srcW).toBeLessThanOrEqual(FRAME_W);
});

test("a sheet whose art already fills the cell is left alone", () => {
  expect(fitSheetToArt(sheet({ x: 10, y: 8, w: 172, h: 190 }), WIDTH, HEIGHT)).toBeNull();
});

test("an empty sheet has nothing to fit", () => {
  expect(fitSheetToArt(sheet(null), WIDTH, HEIGHT)).toBeNull();
});

test("one window serves every frame, so the pet never changes size between frames", () => {
  const pixels = sheet({ x: 72, y: 78, w: 48, h: 52 });
  // A frame where the pet stretches upward is covered by the union of all frames.
  for (let y = 60; y < 78; y += 1) pixels[(y * WIDTH + 100) * 4 + 3] = 255;
  const fit = fitSheetToArt(pixels, WIDTH, HEIGHT)!;
  expect(fit.srcY).toBeLessThanOrEqual(60);
});

test("a small character is zoomed even when one wide effect pose stretches the whole sheet", () => {
  const columns = 4;
  const rows = 3;
  const width = FRAME_W * columns;
  const height = FRAME_H * rows;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const fill = (cellX: number, cellY: number, x0: number, y0: number, w: number, h: number) => {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const px = cellX * FRAME_W + x0 + x;
        const py = cellY * FRAME_H + y0 + y;
        pixels[(py * width + px) * 4 + 3] = 255;
      }
    }
  };
  for (let cellY = 0; cellY < rows; cellY += 1) {
    for (let cellX = 0; cellX < columns; cellX += 1) fill(cellX, cellY, 66, 120, 60, 80);
  }
  // One pose has an effect spanning nearly the whole cell.
  fill(0, 0, 4, 100, 184, 100);
  const fit = fitSheetToArt(pixels, width, height);
  expect(fit).not.toBeNull();
  expect(fit!.srcW).toBeLessThan(FRAME_W);
});
