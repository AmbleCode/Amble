import { runInNewContext } from "node:vm";
import { describe, expect, test } from "vitest";
import { NATIVE_WHEEL_STEPPER_SOURCE } from "./native-page-helpers.generated";
import { createWheelStepper } from "./wheel-steps";

function clocked() {
  let at = 0;
  const step = createWheelStepper(() => at);
  return {
    scroll: (deltaY: number, afterMs = 16, deltaMode = 0) => {
      at += afterMs;
      return step(0, deltaY, deltaMode).dy;
    },
  };
}

describe("wheel steps", () => {
  test("a trackpad moves at once, then one notch per 100 pixels travelled", () => {
    const wheel = clocked();
    const steps = Array.from({ length: 51 }, () => wheel.scroll(4));
    expect(steps[0]).toBe(-1);
    // The first event, then 200 pixels of accumulated travel.
    expect(steps.reduce((total, value) => total + value, 0)).toBe(-3);
  });

  test("every mouse notch still moves, however quickly they arrive", () => {
    const wheel = clocked();
    expect([80, 80, 80, 80].map((delta) => wheel.scroll(delta))).toEqual([-1, -1, -1, -1]);
  });

  test("slow small notches, a reversal and a pause each respond immediately", () => {
    const wheel = clocked();
    expect(wheel.scroll(4)).toBe(-1);
    expect(wheel.scroll(4, 400)).toBe(-1);
    expect(wheel.scroll(-4)).toBe(1);
    expect(wheel.scroll(-4)).toBe(0);
  });

  test("lines and pages are converted before they are counted", () => {
    const wheel = clocked();
    expect(wheel.scroll(3, 16, 1)).toBe(-1);
    expect(wheel.scroll(2, 16, 2)).toBe(-2);
  });

  test("the embedded page uses the same behaviour", () => {
    const create = runInNewContext(
      `${NATIVE_WHEEL_STEPPER_SOURCE}\ncreateWheelStepper`,
    ) as typeof createWheelStepper;
    const step = create(() => 0);
    expect({ ...step(0, 4) }).toEqual({ dx: 0, dy: -1 });
    expect({ ...step(0, 4) }).toEqual({ dx: 0, dy: 0 });
  });
});
