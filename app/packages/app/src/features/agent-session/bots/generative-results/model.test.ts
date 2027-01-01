import { describe, expect, it } from "vitest";
import { lineRange, linePoints, pieSlices, sortedRows } from "./model";

describe("drawing", () => {
  it("sorts numbers as numbers, before text, keeping ties in order", () => {
    const rows = [{ cells: [10] }, { cells: ["b"] }, { cells: [9] }, { cells: ["a"] }];
    expect(sortedRows(rows, { column: 0, descending: false }).map((row) => row.cells[0])).toEqual([
      9,
      10,
      "a",
      "b",
    ]);
    expect(sortedRows(rows, { column: 0, descending: true }).map((row) => row.cells[0])).toEqual([
      "b",
      "a",
      10,
      9,
    ]);
    expect(sortedRows(rows, null)).toEqual(rows);
  });

  it("splits a whole and scales a line, including a flat one", () => {
    expect(pieSlices([{ value: 1 }, { value: 3 }])).toEqual([
      { share: 0.25, start: 0 },
      { share: 0.75, start: 0.25 },
    ]);
    expect(lineRange([{ values: [5, 5] }], false)).toEqual({ low: 4, high: 6 });
    expect(lineRange([{ values: [2, 4] }], true)).toEqual({ low: 0, high: 4 });
    expect(linePoints([0, 4], { low: 0, high: 4 }, 100, 40)).toEqual([
      [0, 40],
      [100, 0],
    ]);
  });
});
