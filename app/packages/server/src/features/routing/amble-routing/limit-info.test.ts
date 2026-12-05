import { describe, expect, test } from "vitest";
import { parseLimitInfo } from "./limit-info.js";

const now = Date.UTC(2026, 9, 27, 20, 0, 0); // 2026-10-27T20:00:00Z
const iso = (ms: number | undefined) => (ms === undefined ? undefined : new Date(ms).toISOString());

describe("parseLimitInfo", () => {
  test("classifies provider failures and leaves unknown errors as plain errors", () => {
    expect(parseLimitInfo({ message: "usage_limit_reached", now }).reason).toBe("usage");
    expect(parseLimitInfo({ message: "429 rate limit", now }).reason).toBe("rate");
    expect(parseLimitInfo({ message: "401 unauthorized", now }).reason).toBe("authentication");
    expect(parseLimitInfo({ message: "socket hang up", now })).toEqual({ reason: "error" });
  });

  test("Retry-After seconds and HTTP date win over message text", () => {
    expect(
      iso(parseLimitInfo({ message: "429", headers: { "Retry-After": "90" }, now }).resetsAt),
    ).toBe("2026-10-27T20:01:30.000Z");
    expect(
      iso(
        parseLimitInfo({
          message: "429",
          headers: { "retry-after": "Tue, 27 Oct 2026 21:00:00 GMT" },
          now,
        }).resetsAt,
      ),
    ).toBe("2026-10-27T21:00:00.000Z");
  });

  test("rate-limit headers give the latest reset and the smallest remaining", () => {
    const info = parseLimitInfo({
      message: "429 rate limit",
      headers: {
        "x-ratelimit-reset-requests": "1m30s",
        "x-ratelimit-reset-tokens": "6m0s",
        "x-ratelimit-remaining-requests": "0",
        "x-ratelimit-remaining-tokens": "120",
        "x-ratelimit-limit-requests": "500",
      },
      now,
    });
    expect(iso(info.resetsAt)).toBe("2026-10-27T20:06:00.000Z");
    expect(info.remaining).toBe(0);
    expect(info.limit).toBe(500);
  });

  test("Anthropic ISO reset headers", () => {
    const info = parseLimitInfo({
      message: "429",
      headers: { "anthropic-ratelimit-tokens-reset": "2026-10-27T22:15:00Z" },
      now,
    });
    expect(iso(info.resetsAt)).toBe("2026-10-27T22:15:00.000Z");
  });

  test("quota error bodies carry resets_in_seconds and resets_at epoch seconds", () => {
    expect(
      iso(
        parseLimitInfo({
          message: '{"error":{"type":"usage_limit_reached","resets_in_seconds":3600}}',
          now,
        }).resetsAt,
      ),
    ).toBe("2026-10-27T21:00:00.000Z");
    expect(
      parseLimitInfo({
        message: `usage_limit_reached {"resets_at":${Math.floor(now / 1000) + 120}}`,
        now,
      }).resetsAt,
    ).toBe(now + 120_000);
  });

  test("reads relative wording and ISO times in messages", () => {
    expect(parseLimitInfo({ message: "Rate limited. Try again in 2h 30m.", now }).resetsAt).toBe(
      now + 9_000_000,
    );
    expect(parseLimitInfo({ message: "Please retry after 30 seconds", now }).resetsAt).toBe(
      now + 30_000,
    );
    expect(
      iso(parseLimitInfo({ message: "quota exceeded, resets 2026-11-01T00:00:00Z", now }).resetsAt),
    ).toBe("2026-11-01T00:00:00.000Z");
  });

  test("clock times use the named zone, else the host zone, and roll to the next day", () => {
    // 3:40pm Chicago (CDT, UTC-5) is 20:40Z, 40 minutes after `now`.
    expect(
      iso(
        parseLimitInfo({
          message: "You've hit your session limit · resets 3:40pm (America/Chicago)",
          now,
        }).resetsAt,
      ),
    ).toBe("2026-10-27T20:40:00.000Z");
    // 6pm New York (EDT, UTC-4) already passed at 20:00Z? 18:00 EDT = 22:00Z, so today.
    expect(
      iso(
        parseLimitInfo({
          message: "You've hit your limit · resets at 6pm",
          now,
          timeZone: "America/New_York",
        }).resetsAt,
      ),
    ).toBe("2026-10-27T22:00:00.000Z");
    // 1pm Chicago is 18:00Z, already past, so it is tomorrow.
    expect(
      iso(parseLimitInfo({ message: "limit reached, resets 1pm (America/Chicago)", now }).resetsAt),
    ).toBe("2026-10-28T18:00:00.000Z");
  });

  test("never reports a reset in the past or an unparseable reset", () => {
    expect(parseLimitInfo({ message: "429", headers: { "retry-after": "-5" }, now }).resetsAt).toBe(
      undefined,
    );
    expect(parseLimitInfo({ message: "resets Mon, rate limit", now }).resetsAt).toBe(undefined);
  });
});

describe("misread reset times", () => {
  test("epoch milliseconds are read as milliseconds", () => {
    const at = now + 120_000;
    expect(
      parseLimitInfo({ message: `usage_limit_reached {"resets_at":${at}}`, now }).resetsAt,
    ).toBe(at);
  });

  test("a reset more than a year away is treated as unknown", () => {
    const far = now + 5 * 365 * 86_400_000;
    expect(
      parseLimitInfo({ message: `quota exceeded resets ${new Date(far).toISOString()}`, now })
        .resetsAt,
    ).toBeUndefined();
    expect(
      parseLimitInfo({ message: "limit", headers: { "retry-after": "999999999" }, now }).resetsAt,
    ).toBeUndefined();
  });
});

test("a structured signal sets the reason and reset before headers or text", () => {
  const at = Date.UTC(2026, 11, 5, 0, 0, 0);
  expect(
    parseLimitInfo({
      message: "the provider said something new",
      now: at,
      signal: { kind: "usage", source: "codex", window: "five_hour", resetsAt: at + 3_600_000 },
    }),
  ).toEqual({ reason: "usage", resetsAt: at + 3_600_000 });
  expect(
    parseLimitInfo({
      message: "402 payment required",
      now: at,
      signal: { kind: "billing", source: "http" },
    }),
  ).toEqual({ reason: "usage" });
});
