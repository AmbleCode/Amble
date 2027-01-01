import { describe, expect, it } from "vitest";
import { parseDurationString } from "./mcp-shared.js";

describe("parseDurationString", () => {
  it.each([
    ["5d", 432_000_000],
    ["1d12h", 129_600_000],
    [" 2d3h4m5s ", 183_845_000],
    ["90", 90_000],
    ["2h30m", 9_000_000],
    ["1h 30m", 5_400_000],
    ["0s", 0],
    ["1m1m", 120_000],
  ])("parses %s", (input, expected) => {
    expect(parseDurationString(input)).toBe(expected);
  });

  it.each(["", "5x", "junk1h", "1hjunk", "1h?30m", "1h, 30m", "-1h", "1.5h", "1D"])(
    "rejects invalid duration %j",
    (input) => {
      expect(() => parseDurationString(input)).toThrow(/Invalid duration format:.*1d/);
    },
  );
});
