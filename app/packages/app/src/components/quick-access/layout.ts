/** Width of the icon-only Quick Access Bar on the far left of wide layouts. */
export const QUICK_ACCESS_BAR_WIDTH = 45;

/** Plugins whose header item is an icon on the bar, not a row in the docked project sidebar. */
export const QUICK_ACCESS_PLUGIN_IDS: ReadonlySet<string> = new Set(["amble-design"]);

/**
 * From this window width the docked project sidebar lists the destinations itself and the icon
 * bar steps aside. Narrower windows, and a collapsed sidebar, keep the bar.
 */
export const MERGED_SIDEBAR_MIN_VIEWPORT_WIDTH = 1100;
