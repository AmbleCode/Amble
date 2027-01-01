import { describe, expect, it, vi } from "vitest";
import { rootSafeAreaMetrics } from "./root-safe-area";

const fixture = vi.hoisted(() => ({ metrics: null as unknown }));
vi.mock("react-native", () => ({ Dimensions: { get: () => ({ width: 390, height: 844 }) } }));
vi.mock("react-native-safe-area-context", () => ({
  get initialWindowMetrics() {
    return fixture.metrics;
  },
}));

describe("rootSafeAreaMetrics", () => {
  it("still has insets when the app starts with no phone screen", () => {
    fixture.metrics = null;
    expect(rootSafeAreaMetrics()).toEqual({
      frame: { x: 0, y: 0, width: 390, height: 844 },
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
    });
  });

  it("keeps the screen's own metrics when there is one", () => {
    fixture.metrics = { frame: {}, insets: { top: 59 } };
    expect(rootSafeAreaMetrics()).toBe(fixture.metrics);
  });
});
