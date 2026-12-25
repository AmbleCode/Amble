import { afterEach, expect, test, vi } from "vitest";
import { isSafetyReportingEnabled } from "./config.js";
afterEach(() => vi.unstubAllEnvs());
test.each(["false", "0", "TRUE", "1", ""])("explicit main flag %s stays off", (flag) => {
  vi.stubEnv("AMBLE_SAFETY_REPORTS_ENABLED", flag);
  expect(isSafetyReportingEnabled()).toBe(false);
});
test("new builds expose reporting by default and accept explicit true", () => {
  vi.stubEnv("AMBLE_SAFETY_REPORTS_ENABLED", undefined);
  expect(isSafetyReportingEnabled()).toBe(true);
  vi.stubEnv("AMBLE_SAFETY_REPORTS_ENABLED", "true");
  expect(isSafetyReportingEnabled()).toBe(true);
});
