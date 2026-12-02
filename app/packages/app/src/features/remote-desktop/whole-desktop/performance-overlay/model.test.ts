import { expect, test } from "vitest";
import { compactDesktopPerformanceText } from "./model";

test("partial reports preserve measured zeroes without inventing missing measurements", () => {
  expect(
    compactDesktopPerformanceText({ measuredAtMs: 10, decodedFps: 0, packetLossPercent: 0 }),
  ).toBe("0 fps decode · 0% loss");
  expect(compactDesktopPerformanceText({ measuredAtMs: 10 })).toBe("Performance data unavailable");
  expect(compactDesktopPerformanceText(null)).toBe("Performance data unavailable");
});

test("network round trip stays distinct from frame and input latency", () => {
  expect(
    compactDesktopPerformanceText({
      measuredAtMs: 10,
      decodedFps: 59.9,
      bitrateKbps: 12550,
      roundTripTimeMs: 12,
      packetLossPercent: 0.2,
    }),
  ).toBe("59.9 fps decode · 12.55 Mbps · 12 ms round trip · 0.2% loss");
});

test("invalid measurements remain unavailable rather than displaying invalid quality claims", () => {
  expect(
    compactDesktopPerformanceText({
      measuredAtMs: 10,
      decodedFps: Number.NaN,
      bitrateKbps: Number.POSITIVE_INFINITY,
      roundTripTimeMs: -1,
    }),
  ).toBe("Performance data unavailable");
});
