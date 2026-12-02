import { describe, expect, it } from "vitest";
import { CSV_VIEW_COLUMNS, CSV_VIEW_ROWS, delimiterFor, parseDelimited } from "./csv";

describe("delimiterFor", () => {
  it("recognizes CSV and TSV members only", () => {
    expect(delimiterFor("data/budget.CSV")).toBe(",");
    expect(delimiterFor("a.tsv")).toBe("\t");
    expect(delimiterFor("a.txt")).toBeNull();
    expect(delimiterFor("csv")).toBeNull();
  });
});

describe("parseDelimited", () => {
  it("parses plain rows with LF and CRLF endings and no trailing newline", () => {
    expect(parseDelimited("a,b,c\r\n1,2,3\n4,5,6", ",").rows).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
      ["4", "5", "6"],
    ]);
  });

  it("handles quoted fields with delimiters, doubled quotes and line breaks", () => {
    const table = parseDelimited('name,note\n"Smith, J","said ""hi"""\n"multi\nline",x\n', ",");
    expect(table.rows).toEqual([
      ["name", "note"],
      ["Smith, J", 'said "hi"'],
      ["multi\nline", "x"],
    ]);
    expect(table.parsedRows).toBe(3);
  });

  it("keeps empty cells and blank-ending rows", () => {
    expect(parseDelimited("a,,c\n,,\n", ",").rows).toEqual([
      ["a", "", "c"],
      ["", "", ""],
    ]);
  });

  it("parses tab-separated text", () => {
    expect(parseDelimited("a\tb\n1\t2", "\t").rows).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("returns an empty table for empty input and never throws on bad quoting", () => {
    expect(parseDelimited("", ",")).toMatchObject({ rows: [], parsedRows: 0, columns: 0 });
    expect(() => parseDelimited('"unterminated,1\n2,3', ",")).not.toThrow();
    expect(parseDelimited('"unterminated,1\n2,3', ",").rows).toHaveLength(1);
  });

  it("bounds rows and columns and reports truncation", () => {
    const wide = Array.from({ length: 30 }, (_, i) => `c${i}`).join(",");
    const text = Array.from({ length: 250 }, () => wide).join("\n");
    const table = parseDelimited(text, ",");
    expect(table.rows).toHaveLength(CSV_VIEW_ROWS);
    expect(table.rows[0]).toHaveLength(CSV_VIEW_COLUMNS);
    expect(table).toMatchObject({
      columns: 30,
      parsedRows: 250,
      truncatedRows: true,
      truncatedColumns: true,
      moreRows: false,
    });
  });

  it("stops at the parse cap and says more rows may exist", () => {
    const text = Array.from({ length: 6000 }, (_, i) => `r${i},x`).join("\n");
    const table = parseDelimited(text, ",");
    expect(table.parsedRows).toBe(5000);
    expect(table.moreRows).toBe(true);
    expect(table.truncatedRows).toBe(true);
  });
});
