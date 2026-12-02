import { expect, test } from "vitest";
import { utils, write } from "xlsx";
import { unzipSync, zipSync, strToU8 } from "fflate";
import { xlsbRecords } from "./layout-xlsb";
import { readSpreadsheet } from "./model";
import { readSpreadsheetLayout } from "./layout-model";
import { styledWorkbookFixture } from "./layout-fixtures";

function drawingRecord(id: string) {
  const body = new Uint8Array(4 + id.length * 2),
    view = new DataView(body.buffer);
  view.setUint32(0, id.length, true);
  for (let index = 0; index < id.length; index++)
    view.setUint16(4 + index * 2, id.charCodeAt(index), true);
  const output = new Uint8Array(3 + body.length);
  output.set([0xa6, 0x04, body.length]); // BrtDrawing 0x0226, short record length.
  output.set(body, 3);
  return output;
}
test("actual XLSB worksheet records resolve saved DrawingML pictures and cached charts", async () => {
  const workbook = utils.book_new();
  utils.book_append_sheet(
    workbook,
    utils.aoa_to_sheet([
      ["Binary picture", "Value"],
      ["First", 1200.5],
    ]),
    "Budget",
  );
  const parts = unzipSync(new Uint8Array(write(workbook, { bookType: "xlsb", type: "array" })));
  const sheet = parts["xl/worksheets/sheet1.bin"],
    end = xlsbRecords(sheet).find((record) => record.type === 0x82)!;
  expect(end).toBeDefined();
  const at = end.body.byteOffset - sheet.byteOffset - 3,
    drawing = drawingRecord("rDrawing");
  const modified = new Uint8Array(sheet.length + drawing.length);
  modified.set(sheet.subarray(0, at));
  modified.set(drawing, at);
  modified.set(sheet.subarray(at), at + drawing.length);
  parts["xl/worksheets/sheet1.bin"] = modified;
  const media = unzipSync(styledWorkbookFixture());
  for (const [name, bytes] of Object.entries(media))
    if (/^xl\/(drawings|media|charts)\//.test(name)) parts[name] = bytes;
  parts["xl/worksheets/_rels/sheet1.bin.rels"] = strToU8(
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rDrawing" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../../drawings/drawing1.xml"/></Relationships>',
  );
  const bytes = zipSync(parts),
    snapshot = bytes.slice(),
    model = readSpreadsheet(bytes, "saved.xlsb");
  const layout = await readSpreadsheetLayout(bytes, model, "saved.xlsb");
  expect(Buffer.from(bytes)).toEqual(Buffer.from(snapshot));
  expect(layout.sheets.get("Budget")!.drawings).toHaveLength(2);
  expect(layout.sheets.get("Budget")!.drawings[0].image!.uri).toMatch(/^data:image\/png;base64,/);
  expect(layout.sheets.get("Budget")!.drawings[1].chart).toMatchObject({
    type: "bar",
    series: [{ values: [1200.5, 800] }],
  });
  expect(layout.notices.has("SPREADSHEET_BINARY_MEDIA_UNSUPPORTED")).toBe(false);
});
test("denies corrupt BIFF12 lengths and type encodings before record allocation", () => {
  expect(() => xlsbRecords(new Uint8Array([0x80]))).toThrow("SPREADSHEET_LAYOUT_INVALID");
  expect(() => xlsbRecords(new Uint8Array([0x80, 0x80, 0]))).toThrow("SPREADSHEET_LAYOUT_INVALID");
  expect(() => xlsbRecords(new Uint8Array([1, 0x80, 0x80, 0x80, 0x80]))).toThrow(
    "SPREADSHEET_LAYOUT_INVALID",
  );
  expect(() => xlsbRecords(new Uint8Array([1, 6, 1]))).toThrow("SPREADSHEET_LAYOUT_INVALID");
});
