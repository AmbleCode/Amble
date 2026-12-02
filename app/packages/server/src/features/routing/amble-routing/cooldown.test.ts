import { expect, test } from "vitest";
import { fallbackCooldownMs } from "./cooldown.js";

const MINUTE = 60_000;

test("a failure without a reset time backs off by reason and doubles per repeat", () => {
  expect(fallbackCooldownMs("error", 0)).toBe(MINUTE);
  expect(fallbackCooldownMs("error", 1)).toBe(2 * MINUTE);
  expect(fallbackCooldownMs("rate", 0)).toBe(5 * MINUTE);
  expect(fallbackCooldownMs("usage", 0)).toBe(15 * MINUTE);
  expect(fallbackCooldownMs("authentication", 0)).toBe(30 * MINUTE);
});

test("the backoff is bounded", () => {
  expect(fallbackCooldownMs("error", 50)).toBe(60 * MINUTE);
  expect(fallbackCooldownMs("authentication", 50)).toBe(6 * 60 * MINUTE);
});
