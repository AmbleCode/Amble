import { expect, test } from "vitest";
import { parseProviderResetHint } from "./index.js";

const NOW = Date.UTC(2026, 9, 26, 10, 0, 0);

test.each([
  ["resets in 30m", NOW + 30 * 60_000],
  ["resets_in_seconds: 90", NOW + 90_000],
  ["retry after 2 minutes", NOW + 2 * 60_000],
  ["Retry-After: 120", NOW + 120_000],
  ["resets at 6pm (America/Chicago)", Date.UTC(2026, 9, 26, 23, 0, 0)],
  ["resets 2:40pm (America/Chicago)", Date.UTC(2026, 9, 26, 19, 40, 0)],
  ["resets_at: 1793012400", 1_793_012_400_000],
  ["resets at 2026-10-26T18:00:00Z", Date.UTC(2026, 9, 26, 18, 0, 0)],
] as const)("parses a bounded reset from %s", (message, expected) => {
  expect(parseProviderResetHint(message, NOW)).toBe(expected);
});

test("uses the host zone when no zone is stated", () => {
  const now = new Date(2026, 9, 26, 10, 0, 0).getTime();
  expect(parseProviderResetHint("You've hit your limit · resets at 6pm", now)).toBe(
    new Date(2026, 9, 26, 18, 0, 0).getTime(),
  );
  expect(parseProviderResetHint("resets at 18:00", now)).toBe(
    new Date(2026, 9, 26, 18, 0, 0).getTime(),
  );
});

test("rolls a passed clock time to the next day", () => {
  const now = new Date(2026, 9, 26, 20, 0, 0).getTime();
  expect(parseProviderResetHint("resets at 6pm", now)).toBe(
    new Date(2026, 9, 27, 18, 0, 0).getTime(),
  );
});

test.each([
  "",
  "resets Mon",
  "42",
  "resets in 99d",
  "resets at 2027-01-01T00:00:00Z",
  "resets at 6pm (Mars/Olympus)",
  "resets at 25:00",
  "the reset policy is documented elsewhere",
])("does not invent a reset for %s", (message) => {
  expect(parseProviderResetHint(message, NOW)).toBeNull();
});
