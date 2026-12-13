import { expect, test } from "vitest";
import { shouldRemeasure, tileGridColumns, tileGridItemStyle } from "./tile-grid";

test("fits as many columns as the minimum tile allows, up to the cap", () => {
  expect(tileGridColumns(672, 200, 12, 3)).toBe(3);
  expect(tileGridColumns(342, 160, 12, 4)).toBe(2);
  expect(tileGridColumns(272, 160, 12, 4)).toBe(1);
  expect(tileGridColumns(2000, 160, 12, 4)).toBe(4);
});

test("an unmeasured or tiny row keeps one column", () => {
  expect(tileGridColumns(0, 160, 12, 4)).toBe(1);
  expect(tileGridColumns(80, 160, 12, 4)).toBe(1);
});

test("tile bases leave room for the gaps and a lone last tile stays one column wide", () => {
  expect(tileGridItemStyle(1)).toEqual({ width: "100%" });
  const three = tileGridItemStyle(3);
  expect(three.flexBasis).toBe(`${100 / 3 - 4}%`);
  expect(three.maxWidth).toBe(`${100 / 3}%`);
  // At the narrowest width that still fits three 200px tiles, the bases plus gaps fit.
  const width = 3 * 200 + 2 * 12;
  expect((3 * (width * (100 / 3 - 4))) / 100 + 2 * 12).toBeLessThanOrEqual(width);
});

test("a scrollbar appearing or disappearing does not change the measured width", () => {
  expect(shouldRemeasure(0, 600)).toBe(true);
  expect(shouldRemeasure(672, 655)).toBe(false);
  expect(shouldRemeasure(655, 672)).toBe(false);
  expect(shouldRemeasure(672, 342)).toBe(true);
});
