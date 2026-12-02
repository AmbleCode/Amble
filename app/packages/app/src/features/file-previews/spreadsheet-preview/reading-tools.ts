import type { CellObject, WorkSheet } from "xlsx";
import {
  spreadsheetCell,
  spreadsheetColumn,
  SPREADSHEET_MAX_COLUMNS,
  SPREADSHEET_MAX_ROWS,
} from "./model";

export interface GridPoint {
  row: number;
  column: number;
}
export interface GridRange {
  first: GridPoint;
  last: GridPoint;
}

export function parseGridPoint(text: string): GridPoint | null {
  const match = /^\$?([a-z]{1,3})\$?([1-9]\d{0,4})$/i.exec(text.trim());
  if (!match) return null;
  let column = 0;
  for (const letter of match[1].toUpperCase()) column = column * 26 + letter.charCodeAt(0) - 64;
  const row = Number(match[2]);
  if (row > SPREADSHEET_MAX_ROWS || column > SPREADSHEET_MAX_COLUMNS) return null;
  return { row: row - 1, column: column - 1 };
}

export function parseGridRange(text: string): GridRange | null {
  const parts = text.trim().split(":");
  if (parts.length > 2) return null;
  const first = parseGridPoint(parts[0]);
  const last = parseGridPoint(parts[1] ?? parts[0]);
  return first && last ? { first, last } : null;
}

export function parseGridTarget(text: string, names: readonly string[]) {
  const separator = text.lastIndexOf("!");
  if (separator < 0) {
    const range = parseGridRange(text);
    return range ? { range, sheetName: undefined } : null;
  }
  const raw = text.slice(0, separator).trim();
  const sheetName =
    raw.startsWith("'") && raw.endsWith("'") ? raw.slice(1, -1).replace(/''/g, "'") : raw;
  const range = parseGridRange(text.slice(separator + 1));
  return names.includes(sheetName) && range ? { range, sheetName } : null;
}

/** Grid-only keys: callers keep input fields outside this handler. */
export function moveGridPoint(point: GridPoint, key: string): GridPoint | null {
  let { row, column } = point;
  switch (key) {
    case "ArrowUp":
      row -= 1;
      break;
    case "ArrowDown":
      row += 1;
      break;
    case "ArrowLeft":
      column -= 1;
      break;
    case "ArrowRight":
      column += 1;
      break;
    case "Home":
      column = 0;
      break;
    case "End":
      column = SPREADSHEET_MAX_COLUMNS - 1;
      break;
    case "PageUp":
      row -= 100;
      break;
    case "PageDown":
      row += 100;
      break;
    default:
      return null;
  }
  return {
    row: Math.max(0, Math.min(SPREADSHEET_MAX_ROWS - 1, row)),
    column: Math.max(0, Math.min(SPREADSHEET_MAX_COLUMNS - 1, column)),
  };
}

export function orderedRange(range: GridRange): GridRange {
  return {
    first: {
      row: Math.min(range.first.row, range.last.row),
      column: Math.min(range.first.column, range.last.column),
    },
    last: {
      row: Math.max(range.first.row, range.last.row),
      column: Math.max(range.first.column, range.last.column),
    },
  };
}

export function gridAddress(point: GridPoint): string {
  return `${spreadsheetColumn(point.column)}${point.row + 1}`;
}
export function gridRangeAddress(range: GridRange): string {
  const first = gridAddress(range.first),
    last = gridAddress(range.last);
  return first === last ? first : `${first}:${last}`;
}
export function inGridRange(point: GridPoint, range: GridRange): boolean {
  const sorted = orderedRange(range);
  return (
    point.row >= sorted.first.row &&
    point.row <= sorted.last.row &&
    point.column >= sorted.first.column &&
    point.column <= sorted.last.column
  );
}

/** Only actual, bounded worksheet cells become find sources; blank grid geometry is not scanned. */
export function populatedCells(
  sheet: WorkSheet,
): { address: string; point: GridPoint; cell: CellObject }[] {
  const result: { address: string; point: GridPoint; cell: CellObject }[] = [];
  for (const address of Object.keys(sheet)) {
    const point = parseGridPoint(address);
    if (!point) continue;
    const cell = sheet[address] as CellObject | undefined;
    if (cell && (cell.v !== undefined || cell.f || cell.s !== undefined))
      result.push({ address, point, cell });
  }
  return result.sort((a, b) => a.point.row - b.point.row || a.point.column - b.point.column);
}

export function usedGridExtent(cells: readonly { point: GridPoint }[]) {
  let rows = 0,
    columns = 0;
  for (const { point } of cells) {
    rows = Math.max(rows, point.row + 1);
    columns = Math.max(columns, point.column + 1);
  }
  return { rows, columns };
}

export function gridRangeSummary(
  cells: readonly { point: GridPoint; cell: CellObject }[],
  range: GridRange,
) {
  let count = 0,
    numericCount = 0,
    sum = 0,
    average = 0;
  for (const entry of cells) {
    if (!inGridRange(entry.point, range)) continue;
    const { v: value, f: formula } = entry.cell;
    if ((value !== undefined && value !== "") || formula) count += 1;
    if (entry.cell.t === "n" && typeof value === "number" && Number.isFinite(value)) {
      numericCount += 1;
      sum += value;
      average = average * ((numericCount - 1) / numericCount) + value / numericCount;
    }
  }
  return {
    count,
    numericCount,
    sum: Number.isFinite(sum) ? sum : null,
    average: numericCount && Number.isFinite(average) ? average : null,
  };
}

/** Build only enough TSV to let the shared copier report its own truncation, without allocating a whole huge range. */
export function gridRangeTsv(
  sheet: WorkSheet,
  selection: GridRange,
  maximumCharacters = 1_048_577,
): string {
  const range = orderedRange(selection);
  const parts: string[] = [];
  let length = 0;
  const append = (text: string) => {
    const part = text.slice(0, Math.max(0, maximumCharacters - length));
    parts.push(part);
    length += part.length;
  };
  const appendCell = (value: string) => {
    if (!/[\t\n\r"]/.test(value)) {
      append(value);
      return;
    }
    append('"');
    // Small temporary chunks avoid doubling a whole oversized cell or retaining
    // one array entry per character. Only the budgeted prefix enters `parts`.
    for (let index = 0; index < value.length; index += 2048) {
      if (length >= maximumCharacters) return;
      append(value.slice(index, index + 2048).replace(/"/g, '""'));
    }
    append('"');
  };
  for (let row = range.first.row; row <= range.last.row; row += 1) {
    if (row > range.first.row) append("\n");
    for (let column = range.first.column; column <= range.last.column; column += 1) {
      if (column > range.first.column) append("\t");
      const value = spreadsheetCell(sheet, row, column).text;
      appendCell(value);
      if (length >= maximumCharacters) return parts.join("");
    }
  }
  return parts.join("");
}
