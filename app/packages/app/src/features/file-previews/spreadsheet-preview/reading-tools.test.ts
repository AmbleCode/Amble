import { describe, expect, it } from "vitest";
import {
  gridRangeSummary,
  gridRangeTsv,
  parseGridRange,
  parseGridTarget,
  moveGridPoint,
  populatedCells,
  usedGridExtent,
} from "./reading-tools";

describe("spreadsheet reading tools", () => {
  it("resolves exact worksheet names and rejects unknown sheets and incomplete ranges", () => {
    expect(parseGridTarget("'Owner''s notes'!$B$102:C103", ["Owner's notes"])).toEqual({
      sheetName: "Owner's notes",
      range: parseGridRange("B102:C103"),
    });
    expect(parseGridTarget("Inventory!B102", ["Inventory"])?.sheetName).toBe("Inventory");
    expect(parseGridTarget("Unknown!A1", ["Inventory"])).toBeNull();
    expect(parseGridTarget("Inventory!A1:B", ["Inventory"])).toBeNull();
  });
  it("moves grid keys across row pages and clamps to existing preview bounds", () => {
    expect(moveGridPoint({ row: 99, column: 0 }, "ArrowDown")).toEqual({ row: 100, column: 0 });
    expect(moveGridPoint({ row: 9999, column: 199 }, "PageDown")).toEqual({
      row: 9999,
      column: 199,
    });
    expect(moveGridPoint({ row: 0, column: 0 }, "ArrowLeft")).toEqual({ row: 0, column: 0 });
    expect(moveGridPoint({ row: 2, column: 3 }, "a")).toBeNull();
  });
  it("accepts absolute and reversed ranges while rejecting partial or oversized addresses", () => {
    expect(parseGridRange("$c$5:A1")).toEqual({
      first: { row: 4, column: 2 },
      last: { row: 0, column: 0 },
    });
    for (const value of ["A", "0", "A0", "A10001", "GS1", "A1:B", "A1:B2:C3", "A 1"])
      expect(parseGridRange(value)).toBeNull();
  });
  it("keeps formatted blank cells in the used extent and avoids scanning phantom grid cells", () => {
    const cells = populatedCells({
      A1: { t: "s", v: "Name" },
      C8: { t: "z", s: { patternType: "solid" } },
      GS1: { t: "n", v: 2 },
      "!ref": "A1:Z1000",
    });
    expect(usedGridExtent(cells)).toEqual({ rows: 8, columns: 3 });
    expect(cells).toHaveLength(2);
  });
  it("summarizes existing numeric values without evaluating formulas and marks overflow", () => {
    const cells = populatedCells({
      A1: { t: "n", v: 5 },
      A2: { t: "n", v: 7, f: "SUM(B1:B2)" },
      A3: { t: "s", v: "note" },
    });
    const range = parseGridRange("A1:A3")!;
    expect(gridRangeSummary(cells, range)).toEqual({
      count: 3,
      numericCount: 2,
      sum: 12,
      average: 6,
    });
    expect(
      gridRangeSummary(
        populatedCells({ A1: { t: "n", v: 1e308 }, A2: { t: "n", v: 1e308 } }),
        range,
      ),
    ).toMatchObject({ sum: null, average: 1e308 });
  });
  it("copies a rectangular range with delimiters escaped and stops at the character budget", () => {
    const sheet = { A1: { t: "s", v: "a\tb" }, B1: { t: "n", v: 12 }, A2: { t: "s", v: 'a"b' } };
    expect(gridRangeTsv(sheet, parseGridRange("A1:B2")!)).toBe('"a\tb"\t12\n"a""b"\t');
    expect(gridRangeTsv(sheet, parseGridRange("A1:GR10000")!, 10)).toHaveLength(10);
  });
  it("bounds quoted oversized cells and excludes date/error payloads from numeric summaries", () => {
    const range = parseGridRange("A1:A3")!;
    const sheet = {
      A1: { t: "s", v: '"'.repeat(2_000_000) },
      A2: { t: "e", v: 7 },
      A3: { t: "n", v: 3 },
    };
    expect(gridRangeTsv(sheet, range, 100)).toBe('"'.repeat(100));
    expect(gridRangeSummary(populatedCells(sheet), range)).toMatchObject({
      count: 3,
      numericCount: 1,
      sum: 3,
      average: 3,
    });
  });
});
