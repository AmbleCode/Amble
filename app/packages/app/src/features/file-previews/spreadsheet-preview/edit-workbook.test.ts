import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { utils, write } from "xlsx";
import { editWorkbook } from "./edit-workbook";
import { readSpreadsheet } from "./model";

function fixture(empty = false) {
  const book = utils.book_new();
  const sheet = utils.aoa_to_sheet(
    empty
      ? []
      : [
          ["Item", "Cost"],
          ["Tea", 12.5],
        ],
  );
  if (!empty) {
    sheet.B2.z = "$0.00";
    sheet.C2 = { t: "n", f: "B2*2", v: 25 };
    sheet["!ref"] = "A1:C2";
  }
  utils.book_append_sheet(book, sheet, "Budget");
  utils.book_append_sheet(book, utils.aoa_to_sheet([["Untouched"]]), "Other");
  const bytes = new Uint8Array(write(book, { type: "array", bookType: "xlsx" }));
  const parts = unzipSync(bytes);
  parts["xl/media/image1.png"] = new Uint8Array([0, 1, 2, 255]);
  parts["xl/charts/chart1.xml"] = strToU8('<chart data="retained"/>');
  return zipSync(parts);
}

test("edits values and formulas while preserving styles, other sheets, images and charts", () => {
  const bytes = fixture();
  const result = editWorkbook(bytes, "budget.xlsx", [
    { sheet: "Budget", address: "B2", input: "17.25" },
    { sheet: "Budget", address: "A2", input: "<Tea & coffee>" },
    { sheet: "Budget", address: "D2", input: "=B2*3" },
    { sheet: "Budget", address: "A4", input: "'0012" },
    { sheet: "Budget", address: "B4", input: "TRUE" },
    { sheet: "Budget", address: "D4", input: "_x0041_" },
  ]);
  const doc = readSpreadsheet(result, "budget.xlsx");
  expect(doc.workbook.Sheets.Budget.B2).toMatchObject({ v: 17.25, w: "$17.25" });
  expect(doc.workbook.Sheets.Budget.A2.v).toBe("<Tea & coffee>");
  expect(doc.workbook.Sheets.Budget.D2.f).toBe("B2*3");
  expect(doc.workbook.Sheets.Budget.A4.v).toBe("0012");
  expect(doc.workbook.Sheets.Budget.B4.v).toBe(true);
  expect(doc.workbook.Sheets.Budget.D4.v).toBe("_x0041_");
  expect(doc.workbook.Sheets.Budget.C2?.w).not.toBe("25");
  const before = unzipSync(bytes),
    after = unzipSync(result);
  for (const name of ["xl/media/image1.png", "xl/charts/chart1.xml", "xl/styles.xml"])
    expect(after[name]).toEqual(before[name]);
  expect(doc.workbook.Sheets.Other.A1.v).toBe("Untouched");
  expect(strFromU8(after["xl/worksheets/sheet1.xml"])).not.toContain("<v>25</v>");
  expect(strFromU8(after["xl/workbook.xml"])).toContain('fullCalcOnLoad="1"');
});

test("adds cells to an empty worksheet and keeps row and cell ordering", () => {
  const result = editWorkbook(fixture(true), "budget.xlsx", [
    { sheet: "Budget", address: "A1", input: "First" },
    { sheet: "Budget", address: "B1", input: "Second" },
    { sheet: "Budget", address: "A2", input: "Third" },
  ]);
  const sheet = readSpreadsheet(result, "budget.xlsx").workbook.Sheets.Budget;
  expect(sheet.A1.v).toBe("First");
  expect(sheet.B1.v).toBe("Second");
  expect(sheet.A2.v).toBe("Third");
});

test("refuses protected, shared-formula and merged interior edits without touching the original", () => {
  const original = fixture();
  for (const [xml, address, code] of [
    ['<sheetProtection sheet="1"/>', "A2", "SPREADSHEET_PROTECTED"],
    [
      '<mergeCells count="1"><mergeCell ref="A1:B1"/></mergeCells>',
      "B1",
      "SPREADSHEET_MERGED_CELL",
    ],
  ]) {
    const parts = unzipSync(original);
    parts["xl/worksheets/sheet1.xml"] = strToU8(
      strFromU8(parts["xl/worksheets/sheet1.xml"]).replace("</worksheet>", xml + "</worksheet>"),
    );
    expect(() =>
      editWorkbook(zipSync(parts), "budget.xlsx", [{ sheet: "Budget", address, input: "x" }]),
    ).toThrow(code);
  }
  const parts = unzipSync(original);
  parts["xl/worksheets/sheet1.xml"] = strToU8(
    strFromU8(parts["xl/worksheets/sheet1.xml"]).replace(
      "<f>B2*2</f>",
      '<f t="array" ref="C2:D2">B2*2</f>',
    ),
  );
  expect(() =>
    editWorkbook(zipSync(parts), "budget.xlsx", [{ sheet: "Budget", address: "D2", input: "x" }]),
  ).toThrow("SPREADSHEET_EDIT_UNSUPPORTED");
  expect(() =>
    editWorkbook(original, "budget.xlsx", [{ sheet: "Budget", address: "A2", input: "=" }]),
  ).toThrow("SPREADSHEET_CELL_INVALID");
});

test("keeps content outside the preview row limit and clears formula caches on other sheets", () => {
  const original = fixture();
  const parts = unzipSync(original);
  parts["xl/worksheets/sheet2.xml"] = strToU8(
    strFromU8(parts["xl/worksheets/sheet2.xml"]).replace(
      "</sheetData>",
      '<row r="11001"><c r="A11001"><f>Budget!B2</f><v>12.5</v></c><c r="B11001" t="inlineStr"><is><t>Beyond preview</t></is></c></row></sheetData>',
    ),
  );
  const result = unzipSync(
    editWorkbook(zipSync(parts), "budget.xlsx", [
      { sheet: "Budget", address: "A2", input: "Coffee" },
    ]),
  );
  const xml = strFromU8(result["xl/worksheets/sheet2.xml"]);
  expect(xml).toContain('r="A11001"');
  expect(xml).toContain("Beyond preview");
  expect(xml).not.toContain("<v>12.5</v>");
});
