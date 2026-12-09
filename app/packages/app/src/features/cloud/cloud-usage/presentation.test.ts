import { expect, test } from "vitest";
import { cloudMeterFixture } from "./fixtures";
import {
  cloudCoverage,
  formatAmount,
  formatHours,
  hasCloudUsage,
  runningPercent,
  windowDays,
} from "./presentation";

test("an allowance is claimed only for verified Cloud coverage", () => {
  expect(cloudCoverage("included", "ai")).toBe("included");
  expect(cloudCoverage("active", "free")).toBe("included");
  expect(cloudCoverage("ending", "premium")).toBe("included");
  expect(cloudCoverage(null, "enterprise")).toBe("included");
  expect(cloudCoverage(undefined, "free")).toBe("not-included");
  expect(cloudCoverage("inactive", "business")).toBe("not-included");
  expect(cloudCoverage(undefined, null)).toBe("unknown");

  const meter = cloudMeterFixture();
  expect(runningPercent(meter, "included")).toBe(12.5);
  expect(runningPercent(meter, "unknown")).toBeNull();
  expect(runningPercent(meter, "not-included")).toBeNull();
  expect(runningPercent(cloudMeterFixture({ allowance: undefined }), "included")).toBeNull();
  expect(runningPercent(cloudMeterFixture({ runningSeconds: 400_000 }), "included")).toBe(100);
});

test("amounts round down and a small amount never reads as zero", () => {
  expect(formatHours(0, "en")).toBe("0");
  expect(formatHours(60, "en")).toBe("<0.1");
  expect(formatHours(45_000, "en")).toBe("12.5");
  // 99.99 hours of 100 must not read as used up.
  expect(formatHours(359_964, "en")).toBe("99.9");
  expect(formatAmount(99.99, 0, "en")).toBe("99");
  expect(formatAmount(0.4, 0, "en")).toBe("<1");
});

test("the window length comes from the report and empty usage is recognised", () => {
  expect(windowDays(cloudMeterFixture())).toBe(31);
  expect(hasCloudUsage(cloudMeterFixture())).toBe(true);
  expect(
    hasCloudUsage(
      cloudMeterFixture({ runningSeconds: 0, retainedDisks: 0, retainedStorageGiB: 0 }),
    ),
  ).toBe(false);
});
