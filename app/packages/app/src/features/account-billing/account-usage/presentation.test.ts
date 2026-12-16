import { expect, test } from "vitest";
import { freeUsageFixture, usageFixture } from "./fixtures";
import { usageAmounts, usageHeadline, usageLabels, visibleUsageMeters } from "./presentation";

test("Free shows relay and monthly preview meters with remaining preview time, plus not-included items", () => {
  const report = freeUsageFixture();
  const meters = visibleUsageMeters(report);
  expect(meters.map((meter) => usageLabels[meter.id])).toEqual([
    "Relay data",
    "Relay requests",
    "Video fallback",
    "Remote viewing",
  ]);
  expect(
    meters.filter((m) => m.state !== "not-included").map((meter) => usageHeadline(meter, true)),
  ).toEqual(["17% used", "20% used", "45 min left"]);
  expect(meters.filter((m) => m.state !== "not-included").map(usageAmounts)).toEqual([
    "500 MB / 3 GB",
    "1,200 / 6,000",
    "15 min / 1 hr",
  ]);
  expect(meters.filter((m) => m.state === "not-included").map((m) => m.id)).toEqual(["video"]);
});

test("paid usage retains its meters and percentage headline", () => {
  const report = usageFixture();
  // The retired hosted AI and hosted voice meters are still parsed but never displayed.
  expect(report.meters.some((meter) => meter.id === "ai")).toBe(true);
  expect(report.meters.some((meter) => meter.id === "voice")).toBe(true);
  expect(visibleUsageMeters(report)).toEqual(
    report.meters.filter((meter) => meter.id !== "ai" && meter.id !== "voice"),
  );
  expect(usageHeadline(report.meters.find((meter) => meter.id === "voice")!)).toBe("25% used");
});

test("Free unavailable and exhausted time stays truthful", () => {
  const report = freeUsageFixture();
  const preview = report.remoteViewingMonthly!;
  expect(usageHeadline({ ...preview, used: 3600, remaining: 0 }, true)).toBe("0 sec left");
  expect(
    usageHeadline({ ...preview, state: "unavailable", used: null, remaining: null }, true),
  ).toBe("Unavailable");
});

test("both Free and paid plans add monthly remote viewing hours after the data meters when reported", () => {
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
  ]);
  expect(usageAmounts(hours)).toBe("3 hr 30 min / 20 hr");
  expect(usageHeadline(hours)).toBe("18% used");
  // An older host sends no hours meter: the list omits it.
  expect(visibleUsageMeters(usageFixture()).some((meter) => meter.id === "remote-viewing")).toBe(
    false,
  );
  const free = freeUsageFixture();
  expect(visibleUsageMeters(free).map((meter) => meter.id)).toEqual([
    "relay",
    "relay-requests",
    "video",
    "remote-viewing",
  ]);
});
