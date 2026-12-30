import { describe, expect, it } from "vitest";
import { ACCELERATION_MAX_SCALE, accelerationScale, createPointerAccelerator } from "./accelerate";

describe("pointer acceleration", () => {
  it("leaves slow slides alone and caps quick ones", () => {
    expect(accelerationScale(0)).toBe(1);
    expect(accelerationScale(0.4)).toBe(1);
    expect(accelerationScale(1.2)).toBeCloseTo(2);
    expect(accelerationScale(2)).toBe(ACCELERATION_MAX_SCALE);
    expect(accelerationScale(50)).toBe(ACCELERATION_MAX_SCALE);
    expect(accelerationScale(Number.NaN)).toBe(1);
  });

  it("scales each step by its own speed and keeps the path continuous", () => {
    let clock = 0;
    const accelerator = createPointerAccelerator(() => clock);
    expect(accelerator.shape({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    clock = 100;
    // 10 px in 100 ms is slow: unchanged.
    expect(accelerator.shape({ x: 10, y: 0 })).toEqual({ x: 10, y: 0 });
    clock = 110;
    // 20 px in 10 ms is 2 px/ms: the cap applies to this step only.
    expect(accelerator.shape({ x: 30, y: 0 })).toEqual({ x: 10 + 20 * 3, y: 0 });
  });

  it("starts again after a reset", () => {
    let clock = 0;
    const accelerator = createPointerAccelerator(() => clock);
    accelerator.shape({ x: 0, y: 0 });
    clock = 10;
    accelerator.shape({ x: 40, y: 0 });
    accelerator.reset();
    expect(accelerator.shape({ x: 5, y: 7 })).toEqual({ x: 5, y: 7 });
  });
});
