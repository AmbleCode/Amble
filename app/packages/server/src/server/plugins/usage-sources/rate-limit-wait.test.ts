import { describe, expect, test } from "vitest";
import { rateLimitWaitMs } from "./index.js";

const limited = (error: string) => ({ status: "error" as const, error });

describe("rate limit wait", () => {
  test("waits at least five minutes for a limited account", () => {
    expect(rateLimitWaitMs(limited("429 Too Many Requests"))).toBe(5 * 60_000);
    expect(rateLimitWaitMs(limited("rate limit, try again in 30s"))).toBe(5 * 60_000);
  });

  test("believes a vendor's wait of a few hours", () => {
    expect(rateLimitWaitMs(limited("rate limit, try again in 3 h"))).toBe(3 * 3_600_000);
    expect(rateLimitWaitMs(limited("rate limit, try again in 24h"))).toBe(24 * 3_600_000);
  });

  test("never holds an account longer than a day, whatever the vendor says", () => {
    expect(rateLimitWaitMs(limited("rate limit, try again in 25h"))).toBe(24 * 3_600_000);
    expect(rateLimitWaitMs(limited("rate limit, try again in 99999999999h"))).toBe(24 * 3_600_000);
    expect(rateLimitWaitMs(limited("rate limit, try again in 1".padEnd(400, "9") + "h"))).toBe(
      24 * 3_600_000,
    );
  });

  test("ignores an error that is not a rate limit", () => {
    expect(rateLimitWaitMs(limited("try again in 3h"))).toBeUndefined();
  });
});
