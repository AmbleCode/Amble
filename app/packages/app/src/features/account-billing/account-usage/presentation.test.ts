import { expect, test } from "vitest";
import { freeUsageFixture, usageFixture } from "./fixtures";
import { usageAmounts, usageHeadline, usageLabels, visibleUsageMeters } from "./presentation";

test("Free shows only Voice, with a time count", () => {
  const meters = visibleUsageMeters(freeUsageFixture());
  expect(meters.map((meter) => usageLabels[meter.id]).sort()).toEqual(["Voice"]);
  expect(meters.map((meter) => usageHeadline(meter, true))).toEqual(["4 min 30 sec left"]);
  expect(meters.map(usageAmounts)).toEqual(["30 sec / 5 min"]);
});

test("paid usage retains its meters and percentage headline", () => {
  const report = usageFixture();
  // The retired hosted-AI meter is still parsed (older hosts send it) but never displayed.
  expect(report.meters.some((meter) => meter.id === "ai")).toBe(true);
  expect(visibleUsageMeters(report)).toEqual(report.meters.filter((meter) => meter.id !== "ai"));
  expect(usageHeadline(report.meters.find((meter) => meter.id === "voice")!)).toBe("25% used");
});

test("Free unavailable and exhausted time stays truthful", () => {
  const report = freeUsageFixture();
  const voice = report.meters.find((meter) => meter.id === "voice")!;
  expect(usageHeadline({ ...voice, used: 300, remaining: 0 }, true)).toBe("0 sec left");
  expect(usageHeadline({ ...voice, state: "unavailable", used: null, remaining: null }, true)).toBe(
    "Unavailable",
  );
});

test("a paid plan shows its monthly remote viewing hours before Voice, and Free never does", () => {
  const hours = {
    id: "remote-viewing" as const,
    state: "available" as const,
    used: 3 * 3600 + 30 * 60,
    limit: 20 * 3600,
    remaining: 16 * 3600 + 30 * 60,
    held: 0,
    period: "utc-month" as const,
    resetAt: "2026-12-01T00:00:00Z",
    estimated: false,
  };
  const paid = { ...usageFixture(), tier: "premium" as const, remoteViewingMonthly: hours };
  const shown = visibleUsageMeters(paid);
  expect(shown.map((meter) => usageLabels[meter.id])).toEqual([
    "Relay data",
    "Relay requests",
    "Video fallback",
    "Remote viewing",
    "Voice",
  ]);
  expect(usageAmounts(hours)).toBe("3 hr 30 min / 20 hr");
  expect(usageHeadline(hours)).toBe("18% used");
  // An older host sends no hours meter: the paid list is unchanged.
  expect(visibleUsageMeters(usageFixture()).some((meter) => meter.id === "remote-viewing")).toBe(
    false,
  );
  // Free has no remote viewing, even if a report carried the field.
  const free = { ...freeUsageFixture(), remoteViewingMonthly: hours };
  expect(visibleUsageMeters(free).map((meter) => meter.id)).toEqual(["voice"]);
});
