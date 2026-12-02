import { expect, test } from "vitest";
import { utils, write } from "xlsx";
import { readSpreadsheet, preflightNumbersLayout, spreadsheetCell } from "./model";
import { readSpreadsheetLayout } from "./layout-model";
import { styledWorkbookFixture, styledOdsFixture } from "./layout-fixtures";
import { drawingBox, layoutPageCells, sheetGeometry, savedLayoutExtent } from "./layout-geometry";
import { packageTarget } from "./layout-xml";
import { boundedNumbersTextStyle, type NumbersTextStyleNode } from "./layout-numbers";
import { readFileSync } from "node:fs";
import { validateSavedMerges } from "./layout-geometry";
import { emptySavedSheet } from "./layout-types";
import { moveLayoutPoint, combineSavedStyles } from "./layout-geometry";
import { unzipSync, zipSync, strToU8 } from "fflate";
import { checkedSavedImage } from "./layout-media";
import type { LayoutPackage } from "./layout-xml";

test("SVG physical units share the aggregate budget rather than their unscaled numeric values", async () => {
  const image = strToU8(
    '<svg xmlns="http://www.w3.org/2000/svg" width="3000pt" height="3000pt"><rect width="1" height="1"/></svg>',
  );
  const pkg: LayoutPackage = {
    files: new Map([
      ["a.svg", image],
      ["b.svg", image],
      ["c.svg", image],
    ]),
    signal: new AbortController().signal,
    nodes: { nodes: 0, text: 0, attributes: 0 },
    graphics: 0,
    chartPoints: 0,
    pixels: 0,
    xmlBytes: 0,
  };
  await expect(checkedSavedImage(pkg, "a.svg")).resolves.toMatchObject({
    svg: expect.stringContaining('width="4000"'),
  });
  await expect(checkedSavedImage(pkg, "b.svg")).resolves.toBeTruthy();
  await expect(checkedSavedImage(pkg, "c.svg")).rejects.toThrow("SPREADSHEET_LAYOUT_LIMIT");
});

test("actual XLSX parts retain styled merged cells, dimensions, cached charts and anchored media", async () => {
  const bytes = styledWorkbookFixture();
  const original = bytes.slice();
  const book = readSpreadsheet(bytes, "rich.xlsx");
  const layout = await readSpreadsheetLayout(bytes, book, "rich.xlsx");
  const sheet = layout.sheets.get("Budget")!;
  const model = book.workbook.Sheets.Budget;
  expect(sheet.styles.get("A1")).toMatchObject({
    fontFamily: "Georgia",
    fontSize: 24,
    bold: true,
    italic: true,
    fill: "#FFDD88",
    color: "#224488",
    horizontal: "center",
    bottom: { width: 3 },
  });
  expect(sheet.rowHeights.get(0)).toBe(48);
  expect(spreadsheetCell(model, 1, 2).text).toBe("$1,200.50");
  expect(sheet.columnWidths.get(0)).toBe(215);
  expect(sheet.merges).toEqual([{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }]);
  expect(sheet.drawings).toHaveLength(2);
  expect(sheet.drawings[0].image?.uri).toMatch(/^data:image\/png;base64,/);
  expect(sheet.drawings[1].chart).toMatchObject({
    type: "bar",
    title: "Quarterly saved results",
    series: [{ values: [1200.5, 800], color: "#224488" }],
  });
  const geometry = sheetGeometry(model, sheet);
  const cells = layoutPageCells(model, sheet, geometry, 0, 4, 3);
  expect(cells.find((cell) => cell.address === "A1")).toMatchObject({
    merged: true,
    width: 325,
    height: 48,
  });
  expect(cells.some((cell) => cell.address === "B1")).toBe(false);
  expect(drawingBox(sheet.drawings[0], geometry)).toMatchObject({
    x: 10,
    y: 144,
    width: 120,
    height: 80,
  });
  expect(savedLayoutExtent(model, sheet, 4, 3).rows).toBeGreaterThan(9);
  expect(Array.from(bytes)).toEqual(Array.from(original));
});
test("external drawings are denied without decoding or following their target", async () => {
  const bytes = styledWorkbookFixture({ external: true });
  const book = readSpreadsheet(bytes, "external.xlsx");
  const layout = await readSpreadsheetLayout(bytes, book, "external.xlsx");
  expect(layout.sheets.get("Budget")?.notices.has("SPREADSHEET_EXTERNAL_MEDIA_BLOCKED")).toBe(true);
  expect(layout.sheets.get("Budget")?.drawings.some((drawing) => drawing.image)).toBe(false);
});
test("actual raster dimensions deny before image decode", async () => {
  const bytes = styledWorkbookFixture({ oversizedImage: true });
  await expect(
    readSpreadsheetLayout(bytes, readSpreadsheet(bytes, "large.xlsx"), "large.xlsx"),
  ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
});
test("SVG scripts/remote references cannot reach a native/web image decoder", async () => {
  const bytes = styledWorkbookFixture({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script><rect width="10" height="10" fill="red" onclick="evil()"/></svg>',
  });
  const layout = await readSpreadsheetLayout(
    bytes,
    readSpreadsheet(bytes, "vector.xlsx"),
    "vector.xlsx",
  );
  expect(layout.sheets.get("Budget")?.drawings[0].image?.svg).not.toMatch(/script|onclick|alert/);
  const nested = styledWorkbookFixture({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><image href="https://external.invalid/private"/></svg>',
  });
  const denied = await readSpreadsheetLayout(
    nested,
    readSpreadsheet(nested, "nested.xlsx"),
    "nested.xlsx",
  );
  expect(denied.sheets.get("Budget")?.notices.has("SPREADSHEET_IMAGE_UNSUPPORTED")).toBe(true);
});
test("unsupported chart kinds remain explicit rather than replaced with invented charts", async () => {
  const bytes = styledWorkbookFixture({ chartType: "bar3DChart" });
  const layout = await readSpreadsheetLayout(
    bytes,
    readSpreadsheet(bytes, "unsupported.xlsx"),
    "unsupported.xlsx",
  );
  expect(layout.sheets.get("Budget")?.notices.has("SPREADSHEET_CHART_UNSUPPORTED")).toBe(true);
});
test("ODS retains real automatic styles, authored dimensions and merges", async () => {
  const bytes = styledOdsFixture();
  const book = readSpreadsheet(bytes, "styled.ods");
  const layout = await readSpreadsheetLayout(bytes, book, "styled.ods");
  const sheet = layout.sheets.get("Styled")!;
  expect(sheet.styles.get("A1")).toMatchObject({
    bold: true,
    italic: true,
    fontSize: 24,
    fill: "#FFDD88",
    horizontal: "center",
  });
  expect(sheet.columnWidths.get(0)).toBeCloseTo(151.18, 1);
  expect(sheet.merges[0].e.c).toBe(1);
});
test("XLSB retains available decoded styles/dimensions without inventing absent drawings", async () => {
  const book = utils.book_new();
  const sheet = utils.aoa_to_sheet([["Binary", 22]]);
  sheet["!cols"] = [{ wpx: 180 }];
  utils.book_append_sheet(book, sheet, "Binary");
  const bytes = new Uint8Array(write(book, { type: "array", bookType: "xlsb" }));
  const decoded = readSpreadsheet(bytes, "binary.xlsb");
  const layout = await readSpreadsheetLayout(bytes, decoded, "binary.xlsb");
  expect(layout.notices.has("SPREADSHEET_BINARY_MEDIA_UNSUPPORTED")).toBe(false);
  expect(layout.sheets.has("Binary")).toBe(true);
  expect(layout.sheets.get("Binary")!.drawings).toEqual([]);
});
test("cancelled layout cannot deliver source data", async () => {
  const bytes = styledWorkbookFixture();
  const controller = new AbortController();
  controller.abort();
  await expect(
    readSpreadsheetLayout(
      bytes,
      readSpreadsheet(bytes, "cancelled.xlsx"),
      "cancelled.xlsx",
      controller.signal,
    ),
  ).rejects.toThrow("SPREADSHEET_LAYOUT_CANCELLED");
});
test("package targets cannot escape the package or turn into a remote URL", () => {
  expect(packageTarget("xl/drawings/drawing1.xml", "../../media/image.png")).toBe(
    "xl/media/image.png",
  );
  for (const target of [
    "../../../../outside",
    "https://external.invalid/a",
    "file:///secret",
    "\\host\\file",
    "/root",
    "image.png?secret",
    "image%2fsecret",
  ])
    expect(packageTarget("xl/sheet.xml", target)).toBeNull();
});
test("Numbers preflight precedes parser use; cyclic text styles are denied", () => {
  expect(() => preflightNumbersLayout(new Uint8Array([1]))).toThrow();
  const style: NumbersTextStyleNode = { id: 1n, character: () => ({}), parent: () => style };
  expect(() => boundedNumbersTextStyle(style)).toThrow("SPREADSHEET_LAYOUT_INVALID");
});
test("actual Numbers bytes use bounded public read-only layout with retained table mapping", async () => {
  const bytes = new Uint8Array(
    readFileSync(new URL("../apple-preview/fixtures/simple.numbers", import.meta.url)),
  );
  const before = Array.from(bytes);
  const book = readSpreadsheet(bytes, "saved.numbers");
  const layout = await readSpreadsheetLayout(bytes, book, "saved.numbers");
  expect(layout.sheets.get("Sheet 1")?.columnWidths.size).toBeGreaterThan(0);
  expect(layout.sheets.get("Sheet 1")?.notices.has("SPREADSHEET_NUMBERS_TABLE_CANVAS")).toBe(true);
  expect(Array.from(bytes)).toEqual(before);
});
test("recursive SVG paint definitions are denied before any native/web decode", async () => {
  const bytes = styledWorkbookFixture({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><defs><clipPath id="loop"><rect width="10" height="10" clip-path="url(#loop)"/></clipPath></defs><rect width="10" height="10" clip-path="url(#loop)"/></svg>',
  });
  await expect(
    readSpreadsheetLayout(bytes, readSpreadsheet(bytes, "cycle.xlsx"), "cycle.xlsx"),
  ).rejects.toThrow("SPREADSHEET_LAYOUT_INVALID");
});
test("overlapping and inverted merges deny in preparation before layout DOM", () => {
  const sheet = emptySavedSheet();
  sheet.merges = [
    { s: { r: 0, c: 0 }, e: { r: 1, c: 1 } },
    { s: { r: 1, c: 1 }, e: { r: 2, c: 2 } },
  ];
  expect(() => validateSavedMerges(sheet)).toThrow("SPREADSHEET_LAYOUT_INVALID");
  sheet.merges = [{ s: { r: 2, c: 2 }, e: { r: 0, c: 0 } }];
  expect(() => validateSavedMerges(sheet)).toThrow("SPREADSHEET_LAYOUT_INVALID");
});
test("merged cells retain usable arrow selection and inherited formatting", () => {
  const sheet = emptySavedSheet();
  sheet.merges = [{ s: { r: 0, c: 0 }, e: { r: 1, c: 1 } }];
  expect(moveLayoutPoint({ row: 0, column: 0 }, "ArrowRight", sheet)).toEqual({
    row: 0,
    column: 2,
  });
  expect(moveLayoutPoint({ row: 0, column: 0 }, "ArrowDown", sheet)).toEqual({ row: 2, column: 0 });
  expect(
    combineSavedStyles({ bold: true, color: "#112233" }, { bold: undefined, italic: true }),
  ).toEqual({ bold: true, italic: true, color: "#112233" });
});
test("ODS style ancestry works independent of declaration order and denies cycles", async () => {
  const parts = unzipSync(styledOdsFixture());
  const content = new TextDecoder().decode(parts["content.xml"]);
  const parent =
    '<style:style style:name="base" style:family="table-cell"><style:text-properties fo:font-weight="bold" fo:font-style="italic" fo:font-size="18pt"/></style:style>';
  const inherited = content
    .replace(
      'style:name="title" style:family="table-cell"',
      'style:name="title" style:family="table-cell" style:parent-style-name="base"',
    )
    .replace(
      'fo:font-weight="bold" fo:font-style="italic" fo:font-size="18pt" fo:color="#224488"',
      'fo:color="#224488"',
    )
    .replace("</office:automatic-styles>", `${parent}</office:automatic-styles>`);
  parts["content.xml"] = strToU8(inherited);
  const bytes = zipSync(parts);
  const book = readSpreadsheet(bytes, "inherited.ods");
  expect(
    (await readSpreadsheetLayout(bytes, book, "inherited.ods")).sheets
      .get("Styled")
      ?.styles.get("A1"),
  ).toMatchObject({ bold: true, italic: true, fontSize: 24 });
  parts["content.xml"] = strToU8(
    inherited.replace(
      'style:name="base" style:family="table-cell"',
      'style:name="base" style:family="table-cell" style:parent-style-name="title"',
    ),
  );
  await expect(readSpreadsheetLayout(zipSync(parts), book, "cyclic.ods")).rejects.toThrow(
    "SPREADSHEET_LAYOUT_INVALID",
  );
});
test("aggregate cached chart points deny before a large SVG/DOM graph can render", async () => {
  const parts = unzipSync(styledWorkbookFixture());
  const xml = new TextDecoder().decode(parts["xl/charts/chart1.xml"]);
  const points = Array.from(
    { length: 1000 },
    (_, i) => `<c:pt idx="${i}"><c:v>${i}</c:v></c:pt>`,
  ).join("");
  const series = xml
    .match(/<c:ser>[\s\S]*?<\/c:ser>/)![0]
    .replace(
      /<c:numCache>[\s\S]*?<\/c:numCache>/,
      `<c:numCache><c:ptCount val="1000"/>${points}</c:numCache>`,
    );
  parts["xl/charts/chart1.xml"] = strToU8(
    xml.replace(/<c:ser>[\s\S]*?<\/c:ser>/, Array.from({ length: 12 }, () => series).join("")),
  );
  const bytes = zipSync(parts);
  const book = readSpreadsheet(bytes, "many-points.xlsx");
  await expect(readSpreadsheetLayout(bytes, book, "many-points.xlsx")).rejects.toThrow(
    "SPREADSHEET_LAYOUT_LIMIT",
  );
});
