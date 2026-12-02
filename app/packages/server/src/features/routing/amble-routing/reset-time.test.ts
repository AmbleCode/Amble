import { describe, expect, test } from "vitest";
import { parseLimitInfo } from "./limit-info.js";
import { parseClockReset } from "./reset-time.js";

const CHICAGO = "America/Chicago";
/** Saturday 2026-11-28 14:00 in Chicago (UTC-6). */
const now = Date.UTC(2026, 10, 28, 20, 0, 0);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const reset = (message: string, at = now, timeZone = "UTC") =>
  parseLimitInfo({ message, now: at, timeZone }).resetsAt;

describe("provider reset times", () => {
  test.each([
    // Claude Code
    ["You've hit your limit · resets 9pm (America/Chicago)", Date.UTC(2026, 10, 29, 3, 0)],
    [
      "You've hit your session limit · resets 2:40pm (America/Chicago)",
      Date.UTC(2026, 10, 28, 20, 40),
    ],
    [
      "You've hit your weekly limit · resets Dec 1, 9pm (America/Chicago)",
      Date.UTC(2026, 11, 2, 3, 0),
    ],
    [
      "You've hit your weekly limit · resets Dec 1 at 9pm (America/Chicago)",
      Date.UTC(2026, 11, 2, 3, 0),
    ],
    ["Claude usage limit reached. resets at 18:00 (Europe/London)", Date.UTC(2026, 10, 29, 18, 0)],
    // Antigravity and Gemini
    ["Individual quota reached. Resets in 118h58m.", now + 118 * HOUR + 58 * 60_000],
    [
      "You have exhausted your capacity. Your quota will reset after 18h31m10s.",
      now + 18 * HOUR + 31 * 60_000 + 10_000,
    ],
    ['429 RESOURCE_EXHAUSTED {"retryDelay": "58s"}', now + 58_000],
    // Codex
    [
      "You've hit your usage limit. Try again in 4 days 2 hours 10 minutes.",
      now + 4 * DAY + 2 * HOUR + 10 * 60_000,
    ],
    [
      "You've hit your usage limit. Try again in 1 day, 3 hours and 5 minutes.",
      now + DAY + 3 * HOUR + 5 * 60_000,
    ],
    ['{"error":{"type":"usage_limit_reached","resets_in_seconds":7200}}', now + 2 * HOUR],
    // API providers
    ["Rate limit exceeded. Please retry after 30 seconds.", now + 30_000],
  ])("reads %s", (message, expected) => {
    expect(reset(message)).toBe(expected);
  });

  test("a time without a zone is in the computer's zone", () => {
    expect(reset("You've hit your usage limit. Try again at 9:00 PM.", now, CHICAGO)).toBe(
      Date.UTC(2026, 10, 29, 3, 0),
    );
    expect(reset("try again at Nov 30th, 2026 9:15 PM.", now, CHICAGO)).toBe(
      Date.UTC(2026, 11, 1, 3, 15),
    );
  });

  test("the named zone wins over the computer's zone", () => {
    expect(reset("resets 9pm (Asia/Kolkata)", now, CHICAGO)).toBe(Date.UTC(2026, 10, 29, 15, 30));
    expect(reset("resets 9pm (UTC)", now, CHICAGO)).toBe(Date.UTC(2026, 10, 28, 21, 0));
  });

  test("a time already past today is tomorrow's", () => {
    expect(reset("resets 1pm (America/Chicago)")).toBe(Date.UTC(2026, 10, 29, 19, 0));
  });

  test("clock changes are applied on the reset's own day", () => {
    // US clocks go forward on 2027-03-14: 9am Chicago that day is UTC-5.
    const beforeSpring = Date.UTC(2027, 2, 13, 18, 0);
    expect(reset("resets 9am (America/Chicago)", beforeSpring)).toBe(Date.UTC(2027, 2, 14, 14, 0));
    // US clocks go back on 2026-11-01: 9am Chicago that day is UTC-6.
    const beforeAutumn = Date.UTC(2026, 9, 31, 18, 0);
    expect(reset("resets 9am (America/Chicago)", beforeAutumn)).toBe(Date.UTC(2026, 10, 1, 15, 0));
  });

  test("a skipped or repeated wall time resolves to the later instant", () => {
    const spring = Date.UTC(2027, 2, 14, 1, 0);
    expect(parseClockReset("resets 2:30am (America/Chicago)", spring, "UTC")).toBe(
      Date.UTC(2027, 2, 14, 8, 30),
    );
    const autumn = Date.UTC(2026, 10, 1, 1, 0);
    expect(parseClockReset("resets 1:30am (America/Chicago)", autumn, "UTC")).toBe(
      Date.UTC(2026, 10, 1, 7, 30),
    );
  });

  test("a January date written in December is next year's", () => {
    const lateDecember = Date.UTC(2026, 11, 30, 12, 0);
    expect(reset("resets Jan 2, 9am (UTC)", lateDecember)).toBe(Date.UTC(2027, 0, 2, 9, 0));
  });

  test.each([
    "You've hit your limit.",
    "resets 9pm (Mars/Olympus_Mons)",
    "resets Feb 30, 9pm (UTC)",
    "resets 13pm (UTC)",
    "resets Nov 1, 9pm (UTC)",
    "resets soon",
  ])("reports no time for %s", (message) => {
    expect(reset(message)).toBeUndefined();
  });
});
