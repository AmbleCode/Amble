import { expect, test } from "vitest";
import { swipeStep } from "./swipe";

test("only a clear sideways swipe moves", () => {
  expect(swipeStep(-90, 10)).toBe(1);
  expect(swipeStep(90, -10)).toBe(-1);
  expect(swipeStep(40, 0)).toBeNull();
  expect(swipeStep(90, 80)).toBeNull();
});
