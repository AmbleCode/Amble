/**
 * Fluid column count for card grids: as many columns as fit at the minimum card
 * width, at least one. Replaces fixed breakpoints so a grid fills whatever width
 * its container has. Shared by the Marketplace and Connections surfaces.
 */
export const CARD_GRID_GAP = 16;

export function cardGridColumns(width: number, minCardWidth: number): number {
  if (!Number.isFinite(width) || width <= 0) return 1;
  return Math.max(1, Math.floor((width + CARD_GRID_GAP) / (minCardWidth + CARD_GRID_GAP)));
}

/** Card width that fills the row exactly for the given column count. */
export function cardGridWidth(width: number, columns: number): number | "100%" {
  if (!Number.isFinite(width) || width <= 0 || columns < 1) return "100%";
  return (width - CARD_GRID_GAP * (columns - 1)) / columns;
}
