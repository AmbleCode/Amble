import { describe, expect, it } from "vitest";
import { buildTimeZoneOptions } from "./schedule-timezone-options";

describe("buildTimeZoneOptions", () => {
  it("includes the current zone, sorted and de-duplicated", () => {
    const options = buildTimeZoneOptions("Europe/Madrid", () => ["UTC", "Europe/Madrid"]);
    expect(options).toContain("Europe/Madrid");
    expect(new Set(options).size).toBe(options.length);
    expect([...options]).toEqual([...options].sort((a, b) => a.localeCompare(b)));
  });

  it("always offers UTC even when the runtime's supported list omits it", () => {
    // Intl.supportedValuesOf("timeZone") does not return UTC in every runtime.
    const options = buildTimeZoneOptions("", () => ["Africa/Abidjan", "America/New_York"]);
    expect(options).toContain("UTC");
    expect(options).toContain("Africa/Abidjan");
  });

  it("falls back to the curated list when the runtime exposes no zone list", () => {
    const options = buildTimeZoneOptions("", () => null);
    expect(options).toContain("UTC");
    expect(options).toContain("America/New_York");
    expect(options).toContain("Asia/Tokyo");
  });

  it("keeps a current zone the runtime does not advertise", () => {
    const options = buildTimeZoneOptions("Custom/Zone", () => ["UTC"]);
    expect(options).toContain("Custom/Zone");
    expect(options).toContain("UTC");
  });
});
