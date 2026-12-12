import { describe, expect, it } from "vitest";
import { resizeKeyDelta } from "@/components/resize-handle-keys";

const pair = { current: 0.7, pairSize: 1 };

describe("resizeKeyDelta", () => {
  it("steps along the resize axis only", () => {
    expect(resizeKeyDelta({ ...pair, direction: "horizontal", key: "ArrowLeft" })).toBe(-0.05);
    expect(resizeKeyDelta({ ...pair, direction: "horizontal", key: "ArrowRight" })).toBe(0.05);
    expect(resizeKeyDelta({ ...pair, direction: "horizontal", key: "ArrowUp" })).toBeNull();
    expect(resizeKeyDelta({ ...pair, direction: "vertical", key: "ArrowUp" })).toBe(-0.05);
  });

  it("goes to either limit and back to an even split", () => {
    expect(resizeKeyDelta({ ...pair, direction: "horizontal", key: "Home" })).toBe(-1);
    expect(resizeKeyDelta({ ...pair, direction: "horizontal", key: "End" })).toBe(1);
    expect(resizeKeyDelta({ ...pair, direction: "horizontal", key: "Enter" })).toBeCloseTo(
      -0.2,
      10,
    );
  });

  it("leaves other keys to the app", () => {
    expect(resizeKeyDelta({ ...pair, direction: "horizontal", key: "Tab" })).toBeNull();
  });
});
