// The pure parts of the chart and table cards a dashboard artifact draws.

export type TableCell = string | number;
export interface TableSort {
  column: number;
  descending: boolean;
}

/** Numbers sort as numbers and come before text; the given order is kept for equal cells. */
export function sortedRows<T extends { cells: readonly TableCell[] }>(
  rows: readonly T[],
  sort: TableSort | null,
): T[] {
  if (!sort) return [...rows];
  const compare = (a: TableCell, b: TableCell) => {
    if (typeof a === "number" && typeof b === "number") return a - b;
    if (typeof a === "number") return -1;
    if (typeof b === "number") return 1;
    return a.localeCompare(b, undefined, { numeric: true });
  };
  const direction = sort.descending ? -1 : 1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        direction * compare(a.row.cells[sort.column]!, b.row.cells[sort.column]!) ||
        a.index - b.index,
    )
    .map((entry) => entry.row);
}

/** Each slice's share of the whole and where it starts, both from 0 to 1. */
export function pieSlices(points: ReadonlyArray<{ value: number }>) {
  const total = points.reduce((sum, point) => sum + point.value, 0);
  let start = 0;
  return points.map((point) => {
    const share = total > 0 ? point.value / total : 0;
    const slice = { share, start };
    start += share;
    return slice;
  });
}

/** The value range a line chart is drawn over. Zero is included for a filled chart. */
export function lineRange(series: ReadonlyArray<{ values: readonly number[] }>, filled: boolean) {
  const all = series.flatMap((entry) => entry.values);
  let low = Math.min(...all, ...(filled ? [0] : []));
  let high = Math.max(...all, ...(filled ? [0] : []));
  if (low === high) {
    low -= 1;
    high += 1;
  }
  return { low, high };
}

/** SVG points for one series in a `width` by `height` box, first value at the left. */
export function linePoints(
  values: readonly number[],
  range: { low: number; high: number },
  width: number,
  height: number,
): Array<[number, number]> {
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  return values.map((value, index) => [
    index * step,
    height - ((value - range.low) / (range.high - range.low)) * height,
  ]);
}

export function formatFigure(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}
