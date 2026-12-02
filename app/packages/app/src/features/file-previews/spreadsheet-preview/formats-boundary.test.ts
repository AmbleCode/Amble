import { expect, test, vi } from "vitest";
import {
  isSpreadsheetFilePath,
  spreadsheetPreviewName,
  SPREADSHEET_MAX_BYTES,
} from "./formats/index";

// Ordinary file classification must work before a viewer loads its byte decoders.
vi.mock("xlsx", () => {
  throw new Error("File classification loaded the spreadsheet decoder");
});
vi.mock("fflate", () => {
  throw new Error("File classification loaded archive decoding");
});

test("classifies spreadsheet names and MIME hints without loading a decoder", () => {
  expect(isSpreadsheetFilePath("Budget.XLSX")).toBe(true);
  expect(isSpreadsheetFilePath("Budget.numbers")).toBe(true);
  expect(isSpreadsheetFilePath("notes.txt")).toBe(false);
  expect(spreadsheetPreviewName("download", "text/csv; charset=utf-8")).toBe("download.csv");
  expect(SPREADSHEET_MAX_BYTES).toBe(8 * 1024 * 1024);
});
