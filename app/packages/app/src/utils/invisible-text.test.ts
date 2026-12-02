import { expect, test } from "vitest";
import { hasVisibleText } from "./invisible-text";

test("a zero-width space is invisible even though trim keeps it", () => {
  expect("\u200b".trim()).toHaveLength(1);
  expect(hasVisibleText("\u200b")).toBe(false);
});

test("format characters and whitespace alone are invisible", () => {
  expect(hasVisibleText("\u200b\u200c\u200d\ufeff \n\t\u00ad")).toBe(false);
  expect(hasVisibleText("")).toBe(false);
});

test("any visible glyph makes the text visible", () => {
  expect(hasVisibleText("\u200bDone")).toBe(true);
  expect(hasVisibleText("🙂")).toBe(true);
});
