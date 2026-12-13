import { useCallback, useMemo, useState } from "react";
import type { DimensionValue, LayoutChangeEvent, ViewStyle } from "react-native";

/**
 * Width changes smaller than this keep the current column count. A scrollbar appearing or
 * disappearing (up to ~17px) must not change the columns: that changes the content's height,
 * which toggles the scrollbar again and never settles.
 */
const WIDTH_HYSTERESIS = 24;

/** Columns that fit `width` with each tile at least `minTile` wide, capped at `maxColumns`. */
export function tileGridColumns(
  width: number,
  minTile: number,
  gap: number,
  maxColumns: number,
): number {
  if (!(width > 0)) return 1;
  const fit = Math.floor((width + gap) / (minTile + gap));
  return Math.max(1, Math.min(maxColumns, fit));
}

/**
 * Percentage sizing for one tile in a wrapping row with `gap` between tiles. The basis leaves
 * room for the gaps and the tile grows into the rest, so a row never overflows its container;
 * the cap keeps a lone tile on the last row from stretching across it.
 */
export function tileGridItemStyle(columns: number): ViewStyle {
  if (columns <= 1) return { width: "100%" };
  const share = 100 / columns;
  return {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: `${share - 4}%` as DimensionValue,
    maxWidth: `${share}%` as DimensionValue,
    minWidth: 0,
  };
}

/** Whether a newly measured width should replace the one the columns were chosen from. */
export function shouldRemeasure(current: number, next: number): boolean {
  return current <= 0 || Math.abs(current - next) > WIDTH_HYSTERESIS;
}

/** Measures a wrapping row of tiles and sizes each tile for the columns that fit. */
export function useTileGrid({
  minTile,
  gap,
  maxColumns,
}: {
  minTile: number;
  gap: number;
  maxColumns: number;
}) {
  const [width, setWidth] = useState(0);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.width;
    setWidth((current) => (shouldRemeasure(current, next) ? next : current));
  }, []);
  const columns = tileGridColumns(width, minTile, gap, maxColumns);
  const itemStyle = useMemo(() => tileGridItemStyle(columns), [columns]);
  return { onLayout, columns, itemStyle };
}
