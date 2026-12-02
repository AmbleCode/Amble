import { describe, expect, it } from "vitest";
import { shouldFlipDesktopPlacement } from "./combobox-placement";

describe("shouldFlipDesktopPlacement", () => {
  it("lets a web bottom-start popover flip above when the space below is short", () => {
    expect(shouldFlipDesktopPlacement(true, false, "bottom-start")).toBe(true);
  });

  it("keeps web top-start callers on their measured placement", () => {
    expect(shouldFlipDesktopPlacement(true, false, "top-start")).toBe(false);
  });

  it("never flips the above-search path", () => {
    expect(shouldFlipDesktopPlacement(true, true, "bottom-start")).toBe(false);
    expect(shouldFlipDesktopPlacement(true, true, "top-start")).toBe(false);
  });

  it("keeps native behavior (flip unless above-search)", () => {
    expect(shouldFlipDesktopPlacement(false, false, "bottom-start")).toBe(true);
    expect(shouldFlipDesktopPlacement(false, false, "top-start")).toBe(true);
    expect(shouldFlipDesktopPlacement(false, true, "bottom-start")).toBe(false);
  });
});
