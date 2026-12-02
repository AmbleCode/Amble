import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { utils, write } from "xlsx";
import { unzipSync, zipSync } from "fflate";
import { readSpreadsheet, spreadsheetCell } from "./model";
import { isSpreadsheetFilePath } from "./formats";
import { decodeAppleDocument } from "../apple-preview/decoding/index";
it("decodes actual Numbers cells with the existing SheetJS reader", () => {
  const bytes = new Uint8Array(
    readFileSync(new URL("../apple-preview/fixtures/simple.numbers", import.meta.url)),
  );
  const doc = readSpreadsheet(bytes, "table.numbers");
  expect(doc.names).toEqual(["Sheet 1"]);
  const sheet = doc.workbook.Sheets[doc.names[0]];
  expect(spreadsheetCell(sheet, 0, 0).text).toBe("a");
  expect(spreadsheetCell(sheet, 1, 2).text).toBe("3");
  expect(spreadsheetCell(sheet, 2, 2).text).toBe("Z");
});
it("bounds Numbers IWA expansion and rejects unsafe archive paths before SheetJS", () => {
  const bomb = zipSync({
    "Index/Document.iwa": new Uint8Array([0, 5, 0, 0, 255, 255, 255, 255, 7]),
  });
  expect(() => readSpreadsheet(bomb, "large.numbers")).toThrow("SPREADSHEET_TOO_LARGE");
  expect(() =>
    readSpreadsheet(zipSync({ "../../Index/Document.iwa": new Uint8Array() }), "unsafe.numbers"),
  ).toThrow("SPREADSHEET_LOAD_FAILED");
});
it("rejects Numbers table dimensions before its decoder can allocate beyond viewer limits", () => {
  // An IWA archive with a typed TableModelArchive (6001), 10001 rows and 3 columns.
  // This deliberately lacks a workbook root: the size diagnostic proves preflight
  // rejects the table before SheetJS's missing-root error could be reached.
  const body = [48, 145, 78, 56, 3];
  const info = [8, 241, 46, 24, body.length];
  const header = [8, 1, 18, info.length, ...info];
  const stream = [header.length, ...header, ...body];
  const block = [stream.length, (stream.length - 1) << 2, ...stream];
  const iwa = new Uint8Array([0, block.length, 0, 0, ...block]);
  expect(() =>
    readSpreadsheet(zipSync({ "Index/Document.iwa": iwa }), "large-table.numbers"),
  ).toThrow("SPREADSHEET_TOO_LARGE");
});
it("reads real XLSB bytes and preserves saved values", () => {
  const book = utils.book_new();
  const sheet = utils.aoa_to_sheet([
    ["Budget", 12],
    ["Total", 24],
  ]);
  sheet.B2.f = "B1*2";
  utils.book_append_sheet(book, sheet, "Plan");
  const bytes = new Uint8Array(write(book, { type: "array", bookType: "xlsb" }));
  const decoded = readSpreadsheet(bytes, "budget.XLSB");
  expect(decoded.names).toEqual(["Plan"]);
  // SheetJS's XLSB writer does not serialize this formula; test the saved value.
  expect(spreadsheetCell(decoded.workbook.Sheets.Plan, 1, 1)).toMatchObject({
    text: "24",
    formula: null,
  });
  expect(isSpreadsheetFilePath("budget.numbers")).toBe(true);
  expect(isSpreadsheetFilePath("budget.xlsb")).toBe(true);
  expect(() => readSpreadsheet(new TextEncoder().encode("private"), "broken.numbers")).toThrow(
    "SPREADSHEET_LOAD_FAILED",
  );
});
it("bounds total Numbers cells and table count across individually allowed tables", () => {
  for (const [body, count] of [
    [[48, 144, 78, 56, 200, 1], 2], // Two 10000 × 200 tables exceed total cell budget.
    [[48, 1, 56, 1], 101], // 101 tiny tables exceed the table budget.
  ] as const) {
    const info = [8, 241, 46, 24, body.length];
    const header = [8, 1, 18, info.length, ...info];
    const stream = [header.length, ...header, ...body];
    const block = [stream.length, (stream.length - 1) << 2, ...stream];
    const frame = [0, block.length, 0, 0, ...block];
    const iwa = new Uint8Array(Array.from({ length: count }, () => frame).flat());
    expect(() =>
      readSpreadsheet(zipSync({ "Index/Document.iwa": iwa }), "many-tables.numbers"),
    ).toThrow("SPREADSHEET_TOO_LARGE");
  }
});

const renamedFormats = ["numbers", "xlsx", "xlsm", "xlsb", "ods", "csv", "tsv"];
const oversizedSnappy = new Uint8Array([0, 5, 0, 0, 255, 255, 255, 255, 7]);
function oversizedTable() {
  const body = [48, 145, 78, 56, 3];
  const info = [8, 241, 46, 24, body.length];
  const header = [8, 1, 18, info.length, ...info];
  const stream = [header.length, ...header, ...body];
  const block = [stream.length, (stream.length - 1) << 2, ...stream];
  return new Uint8Array([0, block.length, 0, 0, ...block]);
}
it.each(renamedFormats)(
  "denies oversized Numbers Snappy/table bytes renamed to %s",
  (extension) => {
    for (const payload of [oversizedSnappy, oversizedTable()]) {
      for (const name of ["Index/Document.iwa", "INDEX/DOCUMENT.iwa"]) {
        expect(() => readSpreadsheet(zipSync({ [name]: payload }), `renamed.${extension}`)).toThrow(
          "SPREADSHEET_TOO_LARGE",
        );
      }
      const inner = zipSync({ "Document.iwa": payload });
      for (const name of ["Index.zip", "INDEX.ZIP", "Metadata/Index.zip"]) {
        expect(() => readSpreadsheet(zipSync({ [name]: inner }), `renamed.${extension}`)).toThrow(
          "SPREADSHEET_TOO_LARGE",
        );
      }
      expect(() =>
        readSpreadsheet(
          zipSync({ "Index.zip": zipSync({ "Index.zip": inner }) }),
          `recursive.${extension}`,
        ),
      ).toThrow("SPREADSHEET_TOO_LARGE");
    }
  },
);
it.each(renamedFormats)(
  "preflights every IWA member in a recognized Numbers file renamed to %s",
  (extension) => {
    const original = new Uint8Array(
      readFileSync(new URL("../apple-preview/fixtures/simple.numbers", import.meta.url)),
    );
    const entries = unzipSync(original);
    for (const payload of [oversizedSnappy, oversizedTable()]) {
      expect(() =>
        readSpreadsheet(
          zipSync({ ...entries, "Data/untrusted.iwa": payload }),
          `renamed.${extension}`,
        ),
      ).toThrow("SPREADSHEET_TOO_LARGE");
    }
  },
);
it.each(["xlsx", "xlsm", "xlsb", "ods", "csv", "tsv"])(
  "still reads real renamed Numbers cells as %s",
  (extension) => {
    const bytes = new Uint8Array(
      readFileSync(new URL("../apple-preview/fixtures/simple.numbers", import.meta.url)),
    );
    const doc = readSpreadsheet(bytes, `renamed.${extension}`);
    expect(spreadsheetCell(doc.workbook.Sheets[doc.names[0]], 1, 2).text).toBe("3");
  },
);
it("records real Keynote text placement without changing or inventing its extraction order", () => {
  const bytes = new Uint8Array(
    readFileSync(new URL("../apple-preview/fixtures/simple.key", import.meta.url)),
  );
  const doc = decodeAppleDocument(bytes, "simple.key");
  expect(doc.kind).toBe("text");
  if (doc.kind !== "text") return;
  const hello = doc.paragraphs.findIndex((text) => text.includes("hello keynote"));
  const second = doc.paragraphs.findIndex((text) => text.includes("second slide"));
  expect(hello).toBeGreaterThanOrEqual(0);
  expect(second).toBeGreaterThanOrEqual(0);
  const placementOutput = new URL(
    "../../../../../../../output/file-readers-tests/keynote-placement.json",
    import.meta.url,
  );
  mkdirSync(new URL(".", placementOutput), { recursive: true });
  writeFileSync(
    placementOutput,
    JSON.stringify(
      {
        fixture: "simple.key",
        textBlocks: doc.paragraphs.length,
        helloBlock: hello + 1,
        secondSlideTextBlock: second + 1,
        initialFlatListItems: 20,
      },
      null,
      2,
    ),
  );
});
it("reads real Numbers nested in Index.zip while bounding recursive wrappers", () => {
  const original = new Uint8Array(
    readFileSync(new URL("../apple-preview/fixtures/simple.numbers", import.meta.url)),
  );
  const nested = zipSync({ "Metadata/INDEX.ZIP": original });
  const doc = readSpreadsheet(nested, "renamed.xlsx");
  expect(spreadsheetCell(doc.workbook.Sheets[doc.names[0]], 1, 2).text).toBe("3");
  let recursive = original;
  for (let depth = 0; depth < 9; depth++) recursive = zipSync({ "Index.zip": recursive });
  expect(() => readSpreadsheet(recursive, "too-deep.xlsb")).toThrow("SPREADSHEET_TOO_LARGE");
});
