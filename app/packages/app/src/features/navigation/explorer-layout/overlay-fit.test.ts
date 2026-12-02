import { describe, expect, it } from "vitest";
import { resolveOverlayPanelWidth } from "./overlay-fit";

describe("resolveOverlayPanelWidth", () => {
  it("fills the container for the right (Explorer) panel so an inset cannot clip its left edge", () => {
    expect(resolveOverlayPanelWidth({ isLeft: false, isCompact: false, width: 951 })).toBe("100%");
    expect(resolveOverlayPanelWidth({ isLeft: false, isCompact: true, width: 951 })).toBe("100%");
  });

  it("fills the container for the compact left drawer", () => {
    expect(resolveOverlayPanelWidth({ isLeft: true, isCompact: true, width: 951 })).toBe("100%");
  });

  it("keeps the resolved width for the wide left sidebar", () => {
    expect(resolveOverlayPanelWidth({ isLeft: true, isCompact: false, width: 320 })).toBe(320);
  });
});
