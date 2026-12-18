import { describe, expect, it } from "vitest";
import { isoOrNull } from "./conversations";

describe("isoOrNull", () => {
  it("returns no date for a zero, negative or non-finite time", () => {
    expect(isoOrNull(0)).toBeNull();
    expect(isoOrNull(-5)).toBeNull();
    expect(isoOrNull(Number.NaN)).toBeNull();
    expect(isoOrNull(undefined)).toBeNull();
  });

  it("returns an ISO time for a real millisecond time", () => {
    expect(isoOrNull(Date.UTC(2026, 11, 1))).toBe("2026-12-01T00:00:00.000Z");
  });
});
