import { describe, expect, it } from "vitest";
import { utils, write } from "xlsx";
import { zipSync } from "fflate";
import { isSpreadsheetFilePath, SPREADSHEET_MAX_BYTES } from "./formats";
import {
  readSpreadsheet,
  spreadsheetCell,
  spreadsheetRange,
  spreadsheetColumnWidth,
  spreadsheetCellPresentation,
  SpreadsheetPreviewError,
} from "./model";

function workbookBytes(bookType: "xlsx" | "xls" | "xlsm" | "ods") {
  const workbook = utils.book_new();
  const sheet = utils.aoa_to_sheet([
    ["Item", "Amount"],
    ["Café", 1234.5],
    ["Total", 2469],
  ]);
  sheet.B2.z = "$#,##0.00";
  sheet.B3.f = "B2*2";
  utils.book_append_sheet(workbook, sheet, "Budget");
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([]), "Empty");
  return new Uint8Array(write(workbook, { type: "array", bookType }));
}

describe("spreadsheet decoding", () => {
  it("retains saved column widths and reads safe solid fills without applying arbitrary styles", () => {
    const sheet = utils.aoa_to_sheet([["Label", 12]]);
    sheet["!cols"] = [{ wch: 30 }, { wpx: 240 }];
    const book = utils.book_new();
    utils.book_append_sheet(book, sheet, "Styled");
    const decoded = readSpreadsheet(
      new Uint8Array(write(book, { type: "array", bookType: "xlsx" })),
      "styled.xlsx",
    ).workbook.Sheets.Styled;
    expect(spreadsheetColumnWidth(decoded, 0)).toBeGreaterThan(180);
    expect(spreadsheetColumnWidth(decoded, 1)).toBeGreaterThan(200);
    sheet.A1.s = { patternType: "solid", fgColor: { rgb: "FFF2CC" } };
    expect(spreadsheetCellPresentation(sheet, 0, 0)).toEqual({ fill: "#FFF2CC", numeric: false });
    sheet.A1.s.fgColor.rgb = "url(secret)";
    expect(spreadsheetCellPresentation(sheet, 0, 0).fill).toBeUndefined();
    expect(spreadsheetCellPresentation(sheet, 0, 1).numeric).toBe(true);
  });
  it.each(["xlsx", "xls", "xlsm", "ods"] as const)(
    "reads real %s bytes and all worksheet names",
    (format) => {
      const doc = readSpreadsheet(workbookBytes(format), `report.${format}`);
      expect(doc.names).toEqual(["Budget", "Empty"]);
      expect(spreadsheetCell(doc.workbook.Sheets.Budget, 1, 0).text).toBe("Café");
      expect(spreadsheetCell(doc.workbook.Sheets.Budget, 1, 1).text).toBe(
        format === "ods" ? "1234.5" : "$1,234.50",
      );
      // The fixture writer does not serialize XLS formula tokens; its saved value
      // remains readable. XLSX/XLSM/ODS fixtures contain the formula itself.
      expect(spreadsheetCell(doc.workbook.Sheets.Budget, 2, 1)).toMatchObject({
        text: "2469",
        formula: format === "xls" ? null : "=B2*2",
      });
      expect(spreadsheetRange(doc.workbook.Sheets.Empty)).toMatchObject({ rows: 0, columns: 0 });
    },
  );

  it("preserves quoted delimiters, multiline values, leading zeros, Unicode and literal formula text in CSV", () => {
    const bytes = new TextEncoder().encode(
      'Name,ID,Note\r\n"Café, 茶",00123,"line one\nline two"\r\nFormula,=SUM(A1:A2),"<script>alert(1)</script>"',
    );
    const doc = readSpreadsheet(bytes, "report.CSV");
    const sheet = doc.workbook.Sheets[doc.names[0]];
    expect(spreadsheetCell(sheet, 1, 0).text).toBe("Café, 茶");
    expect(spreadsheetCell(sheet, 1, 1).text).toBe("00123");
    expect(spreadsheetCell(sheet, 1, 2).text).toBe("line one\nline two");
    expect(spreadsheetCell(sheet, 2, 1)).toMatchObject({ text: "=SUM(A1:A2)", formula: null });
    expect(spreadsheetCell(sheet, 2, 2).text).toBe("<script>alert(1)</script>");
  });

  it("reads TSV with literal commas and bounds sparse, oversized dimensions", () => {
    const doc = readSpreadsheet(new TextEncoder().encode("name\tnote\na,b\t001"), "data.tsv");
    const sheet = doc.workbook.Sheets[doc.names[0]];
    expect(spreadsheetCell(sheet, 1, 0).text).toBe("a,b");
    expect(spreadsheetCell(sheet, 1, 1).text).toBe("001");
    expect(spreadsheetRange({ "!ref": "A1:XFD1048576" })).toEqual({
      rows: 10000,
      columns: 200,
      limited: true,
    });
  });

  it("refuses malformed and mislabeled files with a fixed, content-free diagnostic", () => {
    for (const filename of ["broken.xlsx", "broken.ods", "broken.xls", "secret.numbers"]) {
      expect(() =>
        readSpreadsheet(new TextEncoder().encode("private-file-content"), filename),
      ).toThrow("SPREADSHEET_LOAD_FAILED");
    }
    expect(() => readSpreadsheet(new Uint8Array([0x50, 0x4b, 1]), "broken.xlsx")).toThrow(
      SpreadsheetPreviewError,
    );
  });

  it("refuses oversized files and declared ZIP expansion before workbook parsing", () => {
    expect(() => readSpreadsheet(new Uint8Array(SPREADSHEET_MAX_BYTES + 1), "large.csv")).toThrow(
      "SPREADSHEET_TOO_LARGE",
    );
    const archive = zipSync({ "xl/worksheets/sheet1.xml": new Uint8Array([1]) });
    const view = new DataView(archive.buffer);
    for (let offset = 0; offset < archive.length - 24; offset += 1) {
      if (view.getUint32(offset, true) === 0x02014b50)
        view.setUint32(offset + 24, 33 * 1024 * 1024, true);
    }
    expect(() => readSpreadsheet(archive, "large.xlsx")).toThrow("SPREADSHEET_TOO_LARGE");
  });

  it("recognizes Excel and Numbers extensions without treating ordinary source as spreadsheets", () => {
    expect(isSpreadsheetFilePath("budget.XLSX")).toBe(true);
    expect(isSpreadsheetFilePath("a.tsv")).toBe(true);
    expect(isSpreadsheetFilePath("a.numbers")).toBe(true);
    expect(isSpreadsheetFilePath("a.xlsb")).toBe(true);
    expect(isSpreadsheetFilePath("a.ts")).toBe(false);
  });
});
