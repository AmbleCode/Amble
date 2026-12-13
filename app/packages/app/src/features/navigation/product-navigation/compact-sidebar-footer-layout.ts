import {
  resolveSidebarFooterLayout,
  type SidebarFooterAction,
  type SidebarFooterLayout,
} from "@/components/sidebar-footer-layout";

/**
 * The narrowest the computer card may get when it shares the phone footer's one line with the icon
 * actions. It holds the platform icon, a name that ellipsizes, and the chevron.
 */
export const SIDEBAR_FOOTER_HOST_MIN_WIDTH = 150;

/**
 * The compact footer puts the computer card and the icon actions on one line. The card keeps at
 * least `hostMinWidth`, `fixedSlots` controls (Add project and More) always show, and the
 * remaining actions share what is left, falling behind the caret exactly as in the stacked row.
 * A line too narrow for the card, the fixed controls and the caret sends the card behind the caret
 * too ("hosts" in the overflow), so nothing is pushed past the edge.
 */
export function resolveCompactSidebarFooterLayout(input: {
  rowWidth: number;
  controlSize: number;
  rowPadding: number;
  actions: readonly SidebarFooterAction[];
  hostMinWidth?: number;
  fixedSlots: number;
}): SidebarFooterLayout {
  const { rowWidth, controlSize, fixedSlots, hostMinWidth = SIDEBAR_FOOTER_HOST_MIN_WIDTH } = input;
  if (rowWidth <= 0) {
    return { inline: [], overflow: [] };
  }
  const lineWidth = rowWidth - controlSize * fixedSlots;
  if (lineWidth - controlSize < hostMinWidth) {
    return resolveSidebarFooterLayout({
      rowWidth: Math.max(lineWidth, 1),
      controlSize,
      rowPadding: input.rowPadding,
      actions: input.actions,
      behindCaret: ["hosts"],
    });
  }
  // Keep a measured row measured: a row narrower than the card and fixed controls still places the
  // actions behind the caret rather than reading as unmeasured.
  const actionsWidth = Math.max(lineWidth - hostMinWidth, 1);
  return resolveSidebarFooterLayout({
    rowWidth: actionsWidth,
    controlSize,
    rowPadding: input.rowPadding,
    actions: input.actions,
  });
}
