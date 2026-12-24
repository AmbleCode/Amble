import { describe, expect, it } from "vitest";
import {
  resolveCompactSidebarFooterLayout,
  SIDEBAR_FOOTER_HOST_MIN_WIDTH,
} from "./compact-sidebar-footer-layout";

const TOUCH = 44;
const ROW_PADDING = 8;

// The phone footer's one line: the computer card plus Add project and More (two fixed slots), then
// Usage, Archived, Help and Settings in what is left. The sidebar fills the phone, minus the footer's 8pt inset
// on each side.
describe("compact sidebar footer layout", () => {
  const LINE_ACTIONS = ["usage", "archived", "help", "settings"] as const;
  const FIXED_SLOTS = 2;
  const compact = (phoneWidth: number) =>
    resolveCompactSidebarFooterLayout({
      rowWidth: phoneWidth - 2 * ROW_PADDING,
      controlSize: TOUCH,
      rowPadding: ROW_PADDING,
      actions: LINE_ACTIONS,
      fixedSlots: FIXED_SLOTS,
    });

  // Archived outranks Usage and Help for an inline place (the sidebar's own Usage item and the
  // overflow menu both reach Usage), so a wide phone keeps Archived and Settings inline.
  it("keeps Archived and Settings inline on a wide phone", () => {
    expect(compact(430)).toEqual({
      inline: ["archived", "settings"],
      overflow: ["usage", "help"],
    });
  });

  it("keeps Settings inline and moves the rest behind the caret on a standard phone", () => {
    expect(compact(390)).toEqual({
      inline: ["settings"],
      overflow: ["usage", "archived", "help"],
    });
  });

  it("puts every line action behind the caret on a narrow phone, so the card keeps its width", () => {
    expect(compact(320)).toEqual({
      inline: [],
      overflow: ["usage", "archived", "help", "settings"],
    });
  });

  it("never gives the computer card less than its minimum width", () => {
    for (let phoneWidth = 300; phoneWidth <= 480; phoneWidth += 1) {
      const { inline, overflow } = compact(phoneWidth);
      const rowWidth = phoneWidth - 2 * ROW_PADDING;
      const caret = overflow.length > 0 ? 1 : 0;
      const controls = FIXED_SLOTS + inline.length + caret;
      expect(rowWidth - controls * TOUCH).toBeGreaterThanOrEqual(SIDEBAR_FOOTER_HOST_MIN_WIDTH - 1);
    }
  });

  it("sends the computer card behind the caret when the line cannot hold it", () => {
    expect(compact(220)).toEqual({
      inline: ["settings"],
      overflow: ["usage", "hosts", "archived", "help"],
    });
    expect(compact(180)).toEqual({
      inline: [],
      overflow: ["usage", "hosts", "archived", "help", "settings"],
    });
  });

  it("places nothing before the row has been measured", () => {
    expect(
      resolveCompactSidebarFooterLayout({
        rowWidth: 0,
        controlSize: TOUCH,
        rowPadding: ROW_PADDING,
        actions: LINE_ACTIONS,
        fixedSlots: FIXED_SLOTS,
      }),
    ).toEqual({ inline: [], overflow: [] });
  });
});
