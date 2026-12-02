import { expect, test } from "vitest";
import { meanKnown, measuredRate, pairedDifference, sumKnown, sumTokens } from "./metrics.js";

test("cost and token totals remain unknown if any attempted call is unmeasured", () => {
  expect(sumKnown([0.1, 0.2])).toBeCloseTo(0.3);
  expect(sumKnown([0.1, null, 0.2])).toBeNull();
  expect(sumTokens([4, undefined, 6])).toBeNull();
  expect(sumTokens([4, 6])).toBe(10);
  expect(sumKnown([])).toBe(0);
  expect(sumTokens([0, 0])).toBe(0);
  expect(meanKnown([])).toBeNull();
  expect(meanKnown([1, null])).toBeNull();
  expect(meanKnown([1, 3])).toBe(2);
});

test.each([NaN, Infinity, -1, Number.MAX_VALUE])("invalid measurement %s is unknown", (value) => {
  expect(sumKnown([value])).toBeNull();
  expect(sumTokens([value])).toBeNull();
});

test("overflow and fractional tokens cannot look like measured usage", () => {
  expect(sumKnown([Number.MAX_SAFE_INTEGER, 1])).toBeNull();
  expect(sumTokens([1.5])).toBeNull();
  expect(measuredRate(2, null)).toBeNull();
  expect(measuredRate(2, 0)).toBeNull();
  expect(measuredRate(2, 0.5)).toBe(4);
});

test("paired differences preserve losses as well as wins, rather than best-of-N selection", () => {
  const result = pairedDifference([0, 1, 0, 1], [1, 0, 1, 1]);
  expect(result).toMatchObject({ count: 4, meanDifference: 0.25, wins: 2, losses: 1, ties: 1 });
  expect(result.interval95![0]).toBeLessThan(0);
  expect(result.interval95![1]).toBeGreaterThan(0);
  expect(pairedDifference([0, 1, 0, 1], [1, 0, 1, 1])).toEqual(result);
});

test("empty/singleton samples do not invent an uncertainty interval", () => {
  expect(pairedDifference([], [])).toMatchObject({
    count: 0,
    meanDifference: null,
    interval95: null,
  });
  expect(pairedDifference([0], [1])).toMatchObject({
    count: 1,
    meanDifference: 1,
    interval95: null,
  });
  expect(() => pairedDifference([1], [])).toThrow("HARNESS_EVALUATION_INVALID_METRICS");
  expect(() => pairedDifference([NaN], [1])).toThrow("HARNESS_EVALUATION_INVALID_METRICS");
});

test("correlated cases resample whole repositories rather than pretending each is independent", () => {
  const one = pairedDifference([0, 0, 0], [1, 1, 1], ["repo", "repo", "repo"]);
  expect(one).toMatchObject({ clusterCount: 1, interval95: null, meanDifference: 1 });
  const two = pairedDifference([0, 0, 1, 1], [1, 1, 0, 0], ["a", "a", "b", "b"]);
  expect(two).toMatchObject({ clusterCount: 2, interval95: [-1, 1], meanDifference: 0 });
  expect(() => pairedDifference([0], [1], [])).toThrow("HARNESS_EVALUATION_INVALID_METRICS");
});
