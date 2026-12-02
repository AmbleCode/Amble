import { describe, expect, it } from "vitest";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import type { Theme } from "@/styles/theme";
import {
  createPreviewToolbarRow,
  PREVIEW_TOOLBAR_ALIGNMENT,
  PREVIEW_TOOLBAR_CONTROL_HEIGHT,
} from "./toolbar-layout";

const theme = { spacing: [0, 4, 8, 12] } as unknown as Theme;

describe("preview toolbar row contract", () => {
  it("pins every control to one cross-axis alignment", () => {
    const row = createPreviewToolbarRow(theme);
    expect(PREVIEW_TOOLBAR_ALIGNMENT).toBe("center");
    expect(row.alignItems).toBe("center");
    expect(row.flexDirection).toBe("row");
  });

  it("pads vertically with one symmetric value so the row center is the control center", () => {
    const row = createPreviewToolbarRow(theme);
    expect(row.paddingVertical).toBe(theme.spacing[1]);
    expect(row.paddingHorizontal).toBe(theme.spacing[2]);
  });

  it("sizes toolbar controls from the shared xs tier", () => {
    expect(PREVIEW_TOOLBAR_CONTROL_HEIGHT).toBe(CONTROL_HEIGHTS.sm);
    // Responsive layout value: touch-sized (xs) and pointer-sized (md) breakpoints.
    expect(PREVIEW_TOOLBAR_CONTROL_HEIGHT).toEqual({ xs: 32, md: 28 });
  });
});
