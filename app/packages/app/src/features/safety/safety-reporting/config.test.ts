import { afterEach, expect, test, vi } from "vitest";
import { isSafetyReportingEnabled } from "./config";
const fixture = vi.hoisted(() => ({ config: null as { extra?: Record<string, unknown> } | null }));
vi.mock("expo-constants", () => ({
  default: {
    get expoConfig() {
      return fixture.config;
    },
  },
}));
afterEach(() => {
  fixture.config = null;
  vi.unstubAllEnvs();
});
test.each([undefined, false, "true", "false", 1, null])(
  "client flag %s stays off, even with a runtime environment override",
  (flag) => {
    vi.stubEnv("AMBLE_SAFETY_REPORTS_ENABLED", "true");
    fixture.config = { extra: { ambleSafetyReportsEnabled: flag } };
    expect(isSafetyReportingEnabled()).toBe(false);
  },
);
test("missing client config is off and an explicit build boolean enables the dormant path", () => {
  expect(isSafetyReportingEnabled()).toBe(false);
  fixture.config = { extra: { ambleSafetyReportsEnabled: true } };
  expect(isSafetyReportingEnabled()).toBe(true);
});
