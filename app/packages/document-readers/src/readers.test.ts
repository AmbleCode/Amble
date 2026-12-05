import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { utils, write } from "xlsx";
import { strToU8, zipSync } from "fflate";
import { readOfficeDocument, OfficeReadError } from "@getpaseo/document-readers/office";
import {
  readSpreadsheet,
  spreadsheetCell,
  SpreadsheetPreviewError,
} from "@getpaseo/document-readers/spreadsheet";
import { decodeAppleDocument } from "@getpaseo/document-readers/apple";
import { readPdfText, PdfTextError, type PdfTextDocument } from "@getpaseo/document-readers/pdf";
import { LocalPdfAssets } from "./pdf/assets.js";
import {
  docxFixture,
  legacyDocFixture,
  legacyPptFixture,
  packageFixture,
} from "../../app/src/features/file-previews/office-preview/fixtures.js";
import { samplePdf, protectedPdf, pagedPdf } from "../../app/src/file-pane/pdf-preview/fixtures.js";

function pdfPageText(page: PdfTextDocument["pages"][number]): string {
  return page.items.map((item) => item.text).join("");
}

describe("neutral production readers", () => {
  it.each(["xlsx", "xls", "xlsm", "xlsb", "ods"] as const)(
    "decodes actual %s saved cells",
    (bookType) => {
      const book = utils.book_new();
      const sheet = utils.aoa_to_sheet([
        ["Revenue", 12],
        ["Total", 24],
      ]);
      sheet.B2.f = "B1*2";
      utils.book_append_sheet(book, sheet, "Finance");
      const document = readSpreadsheet(
        new Uint8Array(write(book, { type: "array", bookType })),
        `finance.${bookType}`,
      );
      expect(spreadsheetCell(document.workbook.Sheets.Finance, 1, 1).text).toBe("24");
      expect(document.names).toEqual(["Finance"]);
    },
  );
  it.each(["csv", "tsv"])("decodes %s as inert saved text", (format) => {
    const separator = format === "csv" ? "," : "\t";
    const document = readSpreadsheet(
      strToU8(`Name${separator}Formula\nItem${separator}=1+1`),
      `data.${format}`,
    );
    expect(spreadsheetCell(document.workbook.Sheets[document.names[0]!], 1, 1)).toEqual({
      address: "B2",
      text: "=1+1",
      formula: null,
    });
  });
  it("uses actual Numbers and Pages fixtures through the relocated guards", () => {
    const numbers = readFileSync(
      new URL(
        "../../app/src/features/file-previews/apple-preview/fixtures/simple.numbers",
        import.meta.url,
      ),
    );
    const document = readSpreadsheet(numbers, "table.numbers");
    expect(spreadsheetCell(document.workbook.Sheets[document.names[0]!], 1, 2).text).toBe("3");
    const pages = readFileSync(
      new URL(
        "../../app/src/features/file-previews/apple-preview/fixtures/simple.pages",
        import.meta.url,
      ),
    );
    expect(decodeAppleDocument(pages, "notes.pages").kind).toBe("text");
  });
  it("preserves Numbers and ZIP denial before workbook decoding", () => {
    expect(() =>
      readSpreadsheet(zipSync({ "../Index/Document.iwa": new Uint8Array() }), "bad.numbers"),
    ).toThrow(SpreadsheetPreviewError);
    expect(() =>
      readSpreadsheet(
        zipSync({ "Index/Document.iwa": new Uint8Array([0, 5, 0, 0, 255, 255, 255, 255, 7]) }),
        "bomb.numbers",
      ),
    ).toThrow("SPREADSHEET_TOO_LARGE");
    expect(() => readSpreadsheet(strToU8("private content"), "bad.xlsx")).toThrow(
      "SPREADSHEET_LOAD_FAILED",
    );
  });
  it.each([
    ["docx", docxFixture],
    ["doc", legacyDocFixture],
    ["ppt", legacyPptFixture],
    ["rtf", () => strToU8("{\\rtf1\\ansi Finance plan\\par Review stored values}")],
    [
      "odt",
      () =>
        packageFixture({
          "content.xml":
            '<office:document-content xmlns:office="office" xmlns:text="text"><office:body><office:text><text:p>Finance plan</text:p></office:text></office:body></office:document-content>',
        }),
    ],
    [
      "odp",
      () =>
        packageFixture({
          "content.xml":
            '<office:document-content xmlns:office="office" xmlns:draw="draw" xmlns:text="text"><office:body><office:presentation><draw:page draw:name="Plan"><text:p>Finance plan</text:p></draw:page></office:presentation></office:body></office:document-content>',
        }),
    ],
    [
      "pptx",
      () =>
        packageFixture({
          "ppt/presentation.xml":
            '<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId r:id="rId1"/></p:sldIdLst></p:presentation>',
          "ppt/_rels/presentation.xml.rels":
            '<Relationships><Relationship Id="rId1" Target="slides/slide1.xml"/></Relationships>',
          "ppt/slides/slide1.xml":
            '<p:sld xmlns:p="p" xmlns:a="a"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Finance plan</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
        }),
    ],
  ] as const)("decodes actual %s document content", async (format, fixture) => {
    const document = await readOfficeDocument(fixture(), `notes.${format}`);
    expect(document.pages.length).toBeGreaterThan(0);
    expect(document.pages.some((page) => page.blocks.length > 0)).toBe(true);
  });
  it("retains encrypted/DTD/unsafe archive guards", async () => {
    await expect(readOfficeDocument(legacyDocFixture(true), "secret.doc")).rejects.toThrow(
      OfficeReadError,
    );
    await expect(
      readOfficeDocument(
        packageFixture({
          "word/document.xml":
            '<!DOCTYPE x [<!ENTITY private SYSTEM "file:///private">]><w:document/>',
        }),
        "bad.docx",
      ),
    ).rejects.toThrow("This document is malformed or damaged.");
  });
  it("extracts actual PDF stored text without executing embedded actions", async () => {
    const output = await readPdfText(Uint8Array.from(Buffer.from(samplePdf, "base64")));
    expect(output.pageCount).toBe(2);
    expect(output.pages.map(pdfPageText)).toEqual([
      expect.stringContaining("PDF"),
      expect.stringContaining("PDF"),
    ]);
    expect(output.limited).toBe(false);
  });
  it("limits pages and refuses encrypted/malformed/oversized PDFs", async () => {
    const bounded = await readPdfText(Uint8Array.from(Buffer.from(pagedPdf(201), "base64")));
    expect(bounded.pages).toHaveLength(200);
    expect(bounded.limited).toBe(true);
    await expect(readPdfText(Uint8Array.from(Buffer.from(protectedPdf, "base64")))).rejects.toThrow(
      "PDF_TEXT_ENCRYPTED",
    );
    await expect(readPdfText(strToU8("private bytes"))).rejects.toThrow(PdfTextError);
    await expect(readPdfText(new Uint8Array(10 * 1024 * 1024 + 1))).rejects.toThrow(
      "PDF_TEXT_LIMIT",
    );
  });
  it("cancels PDF extraction and rejects document-directed asset reads", async () => {
    const abort = new AbortController();
    abort.abort();
    await expect(readPdfText(strToU8("%PDF-"), { signal: abort.signal })).rejects.toThrow(
      "PDF_TEXT_CANCELLED",
    );
    const assets = new LocalPdfAssets();
    for (const filename of ["../private", "https://example.invalid/font", "C:secret", "a\\b"])
      await expect(assets.fetch({ kind: "standardFontDataUrl", filename })).rejects.toThrow(
        "PDF_ASSET_UNAVAILABLE",
      );
    await expect(assets.fetch({ kind: "wasmUrl", filename: "openjpeg.wasm" })).rejects.toThrow(
      "PDF_ASSET_UNAVAILABLE",
    );
  });
});
