import { expect, test } from "vitest";
import {
  entryName,
  exhaustedNotice,
  formatResetTime,
  redactedErrorExcerpt,
  returnedToTopNotice,
  switchedNotice,
} from "./notices.js";

const zone = "America/Chicago";
// 2026-10-27 14:00 in Chicago (CDT).
const now = Date.UTC(2026, 9, 27, 19, 0, 0);
const at = (hour: number, minute: number, day = 27) => Date.UTC(2026, 9, day, hour + 5, minute, 0);
const format = { now, timeZone: zone };

const key2 = { index: 1, entry: { id: "a", providerId: "p1", label: "GPT" } };
const key3 = { index: 2, entry: { id: "b", providerId: "p2", label: "Claude Opus" } };

test("names the failed and next entries with the real reason and reset time", () => {
  expect(
    switchedNotice({
      failed: key2,
      next: key3,
      reason: "rate",
      message: "429 rate limit",
      resetsAt: at(15, 40),
      format,
      fork: false,
    }),
  ).toBe(
    "AMBLE_ROUTING_SWITCHED: Key 2 (GPT) failed: rate limit, resets 3:40 PM. Switched to Key 3 (Claude Opus).",
  );
});

test("omits the reset clause when the provider gave none and quotes unclassified errors", () => {
  expect(
    switchedNotice({
      failed: key2,
      next: key3,
      reason: "error",
      message: "socket hang up\nstack trace line",
      format,
      fork: true,
    }),
  ).toBe(
    "AMBLE_ROUTING_SWITCHED: Key 2 (GPT) failed: socket hang up. Switched to Key 3 (Claude Opus). The native session, its cache, provider subagents and in-flight tool state were replaced; older history is still saved in this chat.",
  );
});

test("falls back to the model, then the connection name, for an unlabeled entry", () => {
  expect(entryName({ index: 0, entry: { id: "a", providerId: "p", modelId: "gpt-5" } })).toBe(
    "Key 1 (gpt-5)",
  );
  expect(
    entryName({
      index: 0,
      entry: { id: "a", providerId: "p" },
      connection: { displayName: "Work login" },
    }),
  ).toBe("Key 1 (Work login)");
});

test("adds the weekday or date once the reset is not today", () => {
  expect(formatResetTime(at(15, 40), format)).toBe("3:40 PM");
  expect(formatResetTime(at(9, 5, 29), format)).toBe("Thu 9:05 AM");
  // Daylight time ends Nov 1, so the same UTC offset reads an hour earlier.
  expect(formatResetTime(at(9, 5, 20) + 20 * 86_400_000, format)).toMatch(/^Nov \d+ 8:05 AM$/);
});

test("never puts a key or a long response body into a notice", () => {
  const excerpt = redactedErrorExcerpt(
    `401 invalid key sk-abcdefghijklmnop1234 Bearer abcdefghijklmnopqrstuv ${"x".repeat(300)}`,
  );
  expect(excerpt).not.toContain("sk-abcdefghijklmnop1234");
  expect(excerpt).not.toContain("abcdefghijklmnopqrstuv");
  expect(excerpt.length).toBeLessThanOrEqual(120);
});

test("exhaustion keeps its diagnostic code and the earliest reset", () => {
  const message = exhaustedNotice({
    failed: key3,
    reason: "usage",
    message: "usage_limit_reached",
    nextResetAt: at(16, 0),
    skippedForConsent: true,
    format,
  });
  expect(message).toMatch(
    /^AMBLE_ROUTING_EXHAUSTED: Key 3 \(Claude Opus\) failed: usage limit reached\./,
  );
  expect(message).toContain("The earliest reset is 4:00 PM.");
  expect(message).toContain("has not allowed that service");
});

test("returning to the top says so", () => {
  expect(
    returnedToTopNotice({ from: key3, to: { index: 0, entry: { id: "c", providerId: "p0" } } }),
  ).toBe(
    "AMBLE_ROUTING_RETURNED: Returned to Key 1 (p0), which can be used again. Left Key 3 (Claude Opus).",
  );
});
