import { expect, test } from "vitest";
import { viewSwitchDirection } from "./view-switch-model";

test.each([
  [80, 4, 1, "right"],
  [-80, 4, 1, "left"],
  [14, 0, 1, null],
  [80, 50, 1, null],
  [80, 0, 2, null],
  [Number.NaN, 0, 1, null],
  [80, Number.POSITIVE_INFINITY, 1, null],
])("chrome gesture arbitrates dx=%s dy=%s touches=%s", (dx, dy, touches, expected) => {
  expect(
    viewSwitchDirection({ dx: dx as number, dy: dy as number, touches: touches as number }),
  ).toBe(expected);
});

test("a short drag can begin arbitration without committing navigation", () => {
  expect(viewSwitchDirection({ dx: 30, dy: 2, touches: 1 })).toBe("right");
  expect(viewSwitchDirection({ dx: 30, dy: 2, touches: 0, completing: true })).toBeNull();
  expect(viewSwitchDirection({ dx: 80, dy: 2, touches: 0, completing: true })).toBe("right");
});
