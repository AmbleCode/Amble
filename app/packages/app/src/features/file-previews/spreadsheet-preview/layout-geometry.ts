import { utils, type WorkSheet } from "xlsx";
import { spreadsheetColumnWidth } from "./model";
import { decodedCellStyle } from "./layout-styles";
import type { SavedDrawing, SavedSheetLayout, SavedCellStyle } from "./layout-types";
import { moveGridPoint } from "./reading-tools";

export interface LayoutGeometry {
  columns: number[];
  rows: number[];
  width: number;
  height: number;
}
export interface LayoutBox {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface LayoutCell extends LayoutBox {
  address: string;
  row: number;
  column: number;
  endRow: number;
  endColumn: number;
  style: SavedCellStyle;
  merged: boolean;
}
const finiteSize = (value: number, fallback: number) =>
  Number.isFinite(value) && value >= 0 ? Math.min(600, value) : fallback;
export function sheetGeometry(sheet: WorkSheet, layout: SavedSheetLayout): LayoutGeometry {
  const columns = [0],
    rows = [0];
  for (let i = 0; i < 200; i++)
    columns.push(
      columns[i] + finiteSize(layout.columnWidths.get(i) ?? spreadsheetColumnWidth(sheet, i), 112),
    );
  for (let i = 0; i < 10000; i++)
    rows.push(rows[i] + finiteSize(layout.rowHeights.get(i) ?? 24, 24));
  return { columns, rows, width: columns.at(-1) ?? 0, height: rows.at(-1) ?? 0 };
}
export function drawingBox(drawing: SavedDrawing, geometry: LayoutGeometry): LayoutBox | null {
  const anchor = drawing.anchor;
  const x = geometry.columns[anchor.from.c] + anchor.offsetX,
    y = geometry.rows[anchor.from.r] + anchor.offsetY;
  const width = anchor.to
    ? geometry.columns[anchor.to.c] + (anchor.toOffsetX ?? 0) - x
    : anchor.width;
  const height = anchor.to
    ? geometry.rows[anchor.to.r] + (anchor.toOffsetY ?? 0) - y
    : anchor.height;
  if (
    ![x, y, width, height].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0 ||
    width > 16000 ||
    height > 16000 ||
    width * height > 32_000_000
  )
    return null;
  return { x, y, width, height };
}
export function savedLayoutExtent(
  sheet: WorkSheet,
  layout: SavedSheetLayout,
  rows: number,
  columns: number,
) {
  const geometry = sheetGeometry(sheet, layout);
  for (const merge of layout.merges) {
    rows = Math.max(rows, merge.e.r + 1);
    columns = Math.max(columns, merge.e.c + 1);
  }
  for (const address of layout.styles.keys()) {
    const point = utils.decode_cell(address);
    rows = Math.max(rows, point.r + 1);
    columns = Math.max(columns, point.c + 1);
  }
  for (const drawing of layout.drawings) {
    const box = drawingBox(drawing, geometry);
    if (!box) continue;
    const lastRow = geometry.rows.findIndex((offset) => offset >= box.y + box.height);
    const lastColumn = geometry.columns.findIndex((offset) => offset >= box.x + box.width);
    rows = Math.max(rows, lastRow < 0 ? 10000 : lastRow);
    columns = Math.max(columns, lastColumn < 0 ? 200 : lastColumn);
  }
  return { rows: Math.min(10000, rows), columns: Math.min(200, columns) };
}
/** Merged rectangles are rendered once; pressing them selects their original anchor cell. */
interface PageMerge {
  row: number;
  column: number;
  originalRow: number;
  endRow: number;
  endColumn: number;
}
function pageMergeIndex(
  layout: SavedSheetLayout,
  start: number,
  end: number,
  columnCount: number,
): Map<string, PageMerge> {
  const merged = new Map<string, PageMerge>();
  let visited = 0;
  for (const range of layout.merges) {
    const row = Math.max(start, range.s.r);
    if (row >= end || range.e.r < start) continue;
    for (let r = row; r <= Math.min(end - 1, range.e.r); r++)
      for (let c = range.s.c; c <= Math.min(columnCount - 1, range.e.c); c++) {
        if (++visited > 2_000_000) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
        const key = `${r}:${c}`;
        if (merged.has(key)) throw new Error("SPREADSHEET_LAYOUT_INVALID");
        merged.set(key, {
          row,
          originalRow: range.s.r,
          column: range.s.c,
          endRow: Math.min(end - 1, range.e.r),
          endColumn: Math.min(columnCount - 1, range.e.c),
        });
      }
  }
  return merged;
}
function cellBand(
  layout: SavedSheetLayout,
  row: number,
  column: number,
): SavedCellStyle | undefined {
  if (row < (layout.headerRows ?? 0)) return layout.headerRowStyle;
  if (column < (layout.headerColumns ?? 0)) return layout.headerColumnStyle;
  return layout.defaultStyle;
}
export function combineSavedStyles(...styles: (SavedCellStyle | undefined)[]): SavedCellStyle {
  const result: SavedCellStyle = {};
  for (const style of styles)
    if (style)
      for (const [key, value] of Object.entries(style))
        if (value !== undefined) Object.assign(result, { [key]: value });
  return result;
}
function pageCell(
  sheet: WorkSheet,
  layout: SavedSheetLayout,
  geometry: LayoutGeometry,
  row: number,
  column: number,
  start: number,
  merge: PageMerge | undefined,
): LayoutCell | null {
  if (merge && (merge.row !== row || merge.column !== column)) return null;
  const anchorRow = merge?.originalRow ?? row;
  const address = utils.encode_cell({ r: anchorRow, c: column });
  const width = geometry.columns[(merge?.endColumn ?? column) + 1] - geometry.columns[column];
  const height = geometry.rows[(merge?.endRow ?? row) + 1] - geometry.rows[row];
  if (!width || !height) return null;
  return {
    address,
    row: anchorRow,
    column,
    endRow: merge?.endRow ?? row,
    endColumn: merge?.endColumn ?? column,
    x: geometry.columns[column],
    y: geometry.rows[row] - geometry.rows[start],
    width,
    height,
    merged: Boolean(merge),
    style: combineSavedStyles(
      cellBand(layout, row, column),
      decodedCellStyle(sheet, address),
      layout.styles.get(address),
    ),
  };
}
export function layoutPageCells(
  sheet: WorkSheet,
  layout: SavedSheetLayout,
  geometry: LayoutGeometry,
  start: number,
  rowCount: number,
  columnCount: number,
): LayoutCell[] {
  const cells: LayoutCell[] = [];
  const end = Math.min(10000, start + rowCount);
  const merged = pageMergeIndex(layout, start, end, columnCount);
  for (let row = start; row < end; row++)
    for (let column = 0; column < Math.min(200, columnCount); column++) {
      const cell = pageCell(
        sheet,
        layout,
        geometry,
        row,
        column,
        start,
        merged.get(`${row}:${column}`),
      );
      if (cell) cells.push(cell);
    }
  return cells;
}
export function validateSavedMerges(layout: SavedSheetLayout): void {
  if (layout.merges.length > 10000) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  const rows = new Map<number, { first: number; last: number }[]>();
  let count = 0;
  for (const merge of layout.merges) {
    if (
      ![merge.s.r, merge.s.c, merge.e.r, merge.e.c].every(Number.isInteger) ||
      merge.s.r < 0 ||
      merge.s.c < 0 ||
      merge.e.r >= 10000 ||
      merge.e.c >= 200 ||
      merge.s.r > merge.e.r ||
      merge.s.c > merge.e.c
    )
      throw new Error("SPREADSHEET_LAYOUT_INVALID");
    for (let row = merge.s.r; row <= merge.e.r; row++) {
      if (++count > 2_000_000) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
      const intervals = rows.get(row) ?? [];
      intervals.push({ first: merge.s.c, last: merge.e.c });
      rows.set(row, intervals);
    }
  }
  for (const intervals of rows.values()) {
    intervals.sort((a, b) => a.first - b.first);
    for (let i = 1; i < intervals.length; i++)
      if (intervals[i - 1].last >= intervals[i].first)
        throw new Error("SPREADSHEET_LAYOUT_INVALID");
  }
}
/** Arrow navigation leaves a merged rectangle at its edge, rather than landing on covered cells. */
export function moveLayoutPoint(
  point: { row: number; column: number },
  key: string,
  layout: SavedSheetLayout,
) {
  const next = moveGridPoint(point, key);
  if (!next) return null;
  const merge = layout.merges.find(
    (range) =>
      point.row >= range.s.r &&
      point.row <= range.e.r &&
      point.column >= range.s.c &&
      point.column <= range.e.c,
  );
  if (!merge) return next;
  if (key === "ArrowRight") return { row: point.row, column: Math.min(199, merge.e.c + 1) };
  if (key === "ArrowLeft") return { row: point.row, column: Math.max(0, merge.s.c - 1) };
  if (key === "ArrowDown") return { row: Math.min(9999, merge.e.r + 1), column: point.column };
  if (key === "ArrowUp") return { row: Math.max(0, merge.s.r - 1), column: point.column };
  return next;
}
