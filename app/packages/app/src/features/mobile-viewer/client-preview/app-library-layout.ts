/**
 * The viewer's app-count tiers and the grid geometry that follows from the measured
 * container width.
 *
 * `AppLibrary` is a launcher, so the number of saved apps decides the presentation: one
 * app uses the same grid as a handful, and only a real library needs search and
 * a jump-back-in row. This module is the single source for those thresholds so the native
 * home, the web received-app screen and the developer surfaces cannot disagree about them.
 *
 * Columns come from the measured width rather than the platform, because the same app runs
 * in a phone-width sheet and a 1440px window. `isCompact` only chooses the tile target.
 */

/** Up to this many apps every tile is already on screen. */
export const APP_LIBRARY_GRID_MAX_APPS = 7;
/** From here the library needs search and a jump-back-in row. */
export const APP_LIBRARY_SEARCH_MIN_APPS = 8;
/** How many recently opened apps the jump-back-in row may show. */
export const APP_LIBRARY_RECENTS_MAX = 4;

export const APP_LIBRARY_TILE_WIDTH_COMPACT = 104;
export const APP_LIBRARY_TILE_WIDTH = 144;
export const APP_LIBRARY_MIN_COLUMNS = 2;
export const APP_LIBRARY_MAX_COLUMNS = 8;
/** `theme.spacing[3]`; callers pass their own so the grid gap stays a theme value. */
export const APP_LIBRARY_GAP = 12;
export const APP_LIBRARY_CONTENT_MAX_WIDTH = 960;
export const APP_LIBRARY_FOCUSED_MAX_WIDTH = 480;
export const APP_LIBRARY_ICON_SIZE = 80;
export const APP_LIBRARY_COMPACT_ICON_SIZE = 64;

/**
 * The developer surfaces' "Shared with you" row. Its tiles are a supporting entry point rather
 * than the destination, so they carry a smaller icon in a correspondingly narrower cell.
 */
export const APP_LIBRARY_SECTION_ICON_SIZE = 48;
export const APP_LIBRARY_SECTION_CELL_WIDTH_COMPACT = 72;
export const APP_LIBRARY_SECTION_CELL_WIDTH = 88;

export type AppLibraryTier = "empty" | "grid" | "browsable";

export interface AppLibraryLayout {
  tier: AppLibraryTier;
  /** Columns the full grid uses. Meaningless in the empty tier. */
  columns: number;
  /** The local label filter. The only behaviour that becomes conditional on app count. */
  showSearch: boolean;
  /** The jump-back-in row, and only once this device has actually opened an app. */
  showRecents: boolean;
  /** The `{n} apps shared with you` subtitle. */
  showCount: boolean;
}

export interface AppLibraryLayoutOptions {
  /** Measured container width in points; `0` until the first layout pass. */
  width?: number;
  gap?: number;
  isCompact?: boolean;
  /** Whether this device has opened at least one saved app. */
  hasRecents?: boolean;
}

export function appLibraryTileWidth(isCompact: boolean): number {
  return isCompact ? APP_LIBRARY_TILE_WIDTH_COMPACT : APP_LIBRARY_TILE_WIDTH;
}

/**
 * How many tile columns fit. The minimum is a floor, not a target: on a 320px phone two
 * 104pt columns plus one 12pt gap are 220pt, so the floor never overflows the narrowest
 * width the app supports. Above that the count follows the measured width, capped so tiles
 * never grow into a page of thumbnails.
 */
export function appLibraryColumns(input: {
  width: number;
  gap: number;
  isCompact: boolean;
  /** Overrides the tile target, for a row whose cells are not the library's own. */
  tileWidth?: number;
}): number {
  const tile = input.tileWidth ?? appLibraryTileWidth(input.isCompact);
  const usable = Number.isFinite(input.width) ? Math.max(0, input.width) : 0;
  const fitted =
    usable <= 0 ? APP_LIBRARY_MIN_COLUMNS : Math.floor((usable + input.gap) / (tile + input.gap));
  return Math.min(APP_LIBRARY_MAX_COLUMNS, Math.max(APP_LIBRARY_MIN_COLUMNS, fitted));
}

function resolveAppLibraryTier(saved: number): AppLibraryTier {
  if (saved === 0) return "empty";
  if (saved <= APP_LIBRARY_GRID_MAX_APPS) return "grid";
  return "browsable";
}

export function resolveAppLibraryLayout(
  count: number,
  options: AppLibraryLayoutOptions = {},
): AppLibraryLayout {
  const saved = Math.max(0, Math.floor(count));
  const gap = options.gap ?? APP_LIBRARY_GAP;
  const columns = appLibraryColumns({
    width: options.width ?? 0,
    gap,
    isCompact: options.isCompact ?? false,
  });
  const tier = resolveAppLibraryTier(saved);
  const browsable = tier === "browsable";
  return {
    tier,
    columns,
    showSearch: browsable,
    showRecents: browsable && options.hasRecents === true,
    showCount: saved > 0,
  };
}
