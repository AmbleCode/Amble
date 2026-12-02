import { describe, expect, it } from "vitest";
import {
  INITIAL_COMBOBOX_SHEET_PRESENTATION,
  trackComboboxSheetPresentation,
} from "./combobox-sheet-visibility";

describe("trackComboboxSheetPresentation", () => {
  it("records presentation without closing when the sheet reaches an index", () => {
    expect(trackComboboxSheetPresentation(INITIAL_COMBOBOX_SHEET_PRESENTATION, 0)).toEqual({
      presented: true,
      close: false,
    });
  });

  it("closes when a presented sheet leaves the presented index", () => {
    const presented = { presented: true, close: false };
    expect(trackComboboxSheetPresentation(presented, -1)).toEqual({
      presented: false,
      close: true,
    });
  });

  it("does not close on an index change before the sheet ever presented", () => {
    expect(trackComboboxSheetPresentation(INITIAL_COMBOBOX_SHEET_PRESENTATION, -1)).toEqual({
      presented: false,
      close: false,
    });
  });

  it("does not close twice after the presented index is already cleared", () => {
    const dismissed = trackComboboxSheetPresentation({ presented: true, close: false }, -1);
    expect(trackComboboxSheetPresentation(dismissed, -1)).toEqual({
      presented: false,
      close: false,
    });
  });

  it("allows a fresh close after presenting again", () => {
    const dismissed = trackComboboxSheetPresentation({ presented: true, close: false }, -1);
    const reopened = trackComboboxSheetPresentation(dismissed, 0);
    expect(trackComboboxSheetPresentation(reopened, -1)).toEqual({
      presented: false,
      close: true,
    });
  });
});
