import type { CellAddress, Range } from "xlsx";

export interface SavedBorder {
  color?: string;
  width: number;
  style: "solid" | "dashed" | "dotted";
}
export interface SavedCellStyle {
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
  fill?: string;
  horizontal?: "left" | "center" | "right";
  vertical?: "top" | "center" | "bottom";
  wrap?: boolean;
  rotation?: number;
  numberFormat?: string;
  top?: SavedBorder;
  bottom?: SavedBorder;
  left?: SavedBorder;
  right?: SavedBorder;
}
export interface DrawingAnchor {
  from: CellAddress;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  to?: CellAddress;
  toOffsetX?: number;
  toOffsetY?: number;
}
export interface SavedChartSeries {
  name: string;
  values: number[];
  labels: string[];
  color: string;
}
export interface SavedChart {
  type: "bar" | "line" | "pie";
  title: string;
  series: SavedChartSeries[];
}
export interface SavedDrawing {
  id: string;
  anchor: DrawingAnchor;
  image?: { uri: string; svg?: string };
  chart?: SavedChart;
}
export interface SavedSheetLayout {
  styles: Map<string, SavedCellStyle>;
  columnWidths: Map<number, number>;
  rowHeights: Map<number, number>;
  merges: Range[];
  drawings: SavedDrawing[];
  notices: Set<string>;
  defaultStyle?: SavedCellStyle;
  headerRowStyle?: SavedCellStyle;
  headerColumnStyle?: SavedCellStyle;
  headerRows?: number;
  headerColumns?: number;
}
export interface SavedWorkbookLayout {
  sheets: Map<string, SavedSheetLayout>;
  notices: Set<string>;
  format: string;
}
export const SHEET_LAYOUT_LIMITS = {
  cells: 2_000_000,
  styles: 10_000,
  graphics: 100,
  chartSeries: 16,
  chartPoints: 1000,
  chartPointsTotal: 10000,
  xmlBytes: 8 * 1024 * 1024,
  members: 2000,
  expandedBytes: 32 * 1024 * 1024,
} as const;
export function emptySavedSheet(): SavedSheetLayout {
  return {
    styles: new Map(),
    columnWidths: new Map(),
    rowHeights: new Map(),
    merges: [],
    drawings: [],
    notices: new Set(),
  };
}
