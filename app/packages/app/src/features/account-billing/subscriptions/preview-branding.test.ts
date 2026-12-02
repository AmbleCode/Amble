import { describe, expect, it } from "vitest";
import { showsPreviewSplash } from "./preview-branding";

describe("showsPreviewSplash", () => {
  it("shows branding only on the free plan", () => {
    expect(showsPreviewSplash("free")).toBe(true);
  });

  it("never brands a paid plan", () => {
    for (const tier of ["premium", "ai", "business"] as const) {
      expect(showsPreviewSplash(tier)).toBe(false);
    }
  });

  it("fails closed when the tier is unknown", () => {
    expect(showsPreviewSplash(null)).toBe(false);
    expect(showsPreviewSplash(undefined)).toBe(false);
  });
});
