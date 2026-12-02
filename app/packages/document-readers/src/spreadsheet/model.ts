import { unzipSync } from "fflate";
import { read, utils, type CellObject, type WorkBook, type WorkSheet } from "xlsx";
import {
  readBoundedAppleArchive,
  validateAppleIwa,
  ApplePreviewError,
} from "../apple/decoding/index.js";

import { isSpreadsheetFilePath, SPREADSHEET_MAX_BYTES } from "./formats.js";
export const SPREADSHEET_MAX_ROWS = 10_000;
export const SPREADSHEET_MAX_COLUMNS = 200;
const MAX_EXPANDED_BYTES = 32 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 2_000;
const MAX_SHEETS = 100;

export class SpreadsheetPreviewError extends Error {
  constructor(public readonly code: "SPREADSHEET_LOAD_FAILED" | "SPREADSHEET_TOO_LARGE") {
    super(code);
    this.name = "SpreadsheetPreviewError";
  }
}

export interface SpreadsheetDocument {
  names: string[];
  workbook: WorkBook;
}

function checkFormat(
  bytes: Uint8Array,
  filename: string,
  textual: boolean,
  extension: string | undefined,
): boolean {
  if (!isSpreadsheetFilePath(filename)) throw new Error("Unsupported format");
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!textual && extension !== "xls" && !zip) throw new Error("Invalid workbook");
  if (extension === "xls" && ![0xd0, 0x09, 0x3c].includes(bytes[0]))
    throw new Error("Invalid workbook");
  return zip ? checkArchive(bytes) : false;
}

// Inspect the ZIP directory without inflating it, before the workbook decoder.
// This bounds declared expanded data, including shared strings and embedded assets.
function checkArchive(bytes: Uint8Array): boolean {
  let expanded = 0;
  let entries = 0;
  let numbers = false;
  unzipSync(bytes, {
    filter(file) {
      // SheetJS strips NULs while resolving nested Index.zip names. Refuse those
      // malformed names before its dispatch can bypass the Numbers preflight.
      if (file.name.includes("\0")) throw new SpreadsheetPreviewError("SPREADSHEET_LOAD_FAILED");
      const name = file.name.replace(/\\/g, "/").toLowerCase();
      // SheetJS matches the document marker case-insensitively and CFB.find
      // resolves Index.zip by leaf name, including one in a subdirectory.
      if (name === "index/document.iwa" || /(?:^|\/)index\.zip$/.test(name)) numbers = true;
      expanded += file.originalSize;
      entries += 1;
      if (expanded > MAX_EXPANDED_BYTES || entries > MAX_ARCHIVE_ENTRIES) {
        throw new SpreadsheetPreviewError("SPREADSHEET_TOO_LARGE");
      }
      return false;
    },
  });
  return numbers;
}

function checkNumbersContainer(bytes: Uint8Array): void {
  const budget = { expanded: 0, members: 0 };
  const archives = [{ bytes, depth: 0 }];
  const iwa = new Map<string, Uint8Array>();
  for (let index = 0; index < archives.length; index++) {
    const archive = archives[index];
    const entries = readBoundedAppleArchive(archive.bytes, budget);
    for (const [name, data] of entries) {
      // SheetJS visits every .iwa member once it recognizes Numbers, including
      // members outside Index/. Only the validator's key is normalized here;
      // source bytes, workbook names and download names are never changed.
      if (/\.iwa$/i.test(name)) iwa.set(`Index/member-${iwa.size}.iwa`, data);
      if (/(?:^|\/)index\.zip$/i.test(name)) {
        if (archive.depth >= 8) throw new ApplePreviewError("APPLE_TOO_LARGE");
        archives.push({ bytes: data, depth: archive.depth + 1 });
      }
    }
  }
  validateAppleIwa(iwa, budget, true);
}

/** Run the existing Numbers ZIP/IWA/table preflight before any additional read-only parser. */
export function preflightNumbersLayout(bytes: Uint8Array): void {
  if (bytes.length > SPREADSHEET_MAX_BYTES)
    throw new SpreadsheetPreviewError("SPREADSHEET_TOO_LARGE");
  checkArchive(bytes);
  checkNumbersContainer(bytes);
}

export function readSpreadsheet(bytes: Uint8Array, filename: string): SpreadsheetDocument {
  if (bytes.byteLength > SPREADSHEET_MAX_BYTES) {
    throw new SpreadsheetPreviewError("SPREADSHEET_TOO_LARGE");
  }
  const extension = filename.split(".").at(-1)?.toLowerCase();
  const textual = extension === "csv" || extension === "tsv";
  try {
    const numbersContainer = checkFormat(bytes, filename, textual, extension);
    if (extension === "numbers" || numbersContainer) {
      checkNumbersContainer(bytes);
    }
    const textualInput = textual && !numbersContainer;
    const workbook = read(textualInput ? new TextDecoder().decode(bytes) : bytes, {
      type: textualInput ? "string" : "array",
      raw: true,
      FS: extension === "tsv" ? "\t" : undefined,
      sheetRows: SPREADSHEET_MAX_ROWS,
      cellHTML: false,
      cellStyles: true,
      cellFormula: true,
      cellText: true,
      bookVBA: false,
    });
    if (workbook.SheetNames.length > MAX_SHEETS) {
      throw new SpreadsheetPreviewError("SPREADSHEET_TOO_LARGE");
    }
    if (!workbook.SheetNames.length) throw new Error("No worksheets");
    return { names: workbook.SheetNames, workbook };
  } catch (error) {
    if (error instanceof ApplePreviewError && error.code === "APPLE_TOO_LARGE")
      throw new SpreadsheetPreviewError("SPREADSHEET_TOO_LARGE");
    if (error instanceof SpreadsheetPreviewError) throw error;
    // Decoder errors can contain source bytes or host paths. Only expose a fixed code.
    throw new SpreadsheetPreviewError("SPREADSHEET_LOAD_FAILED");
  }
}

export function spreadsheetRange(sheet: WorkSheet) {
  const range = utils.decode_range(sheet["!ref"] ?? "A1");
  const full = utils.decode_range(sheet["!fullref"] ?? sheet["!ref"] ?? "A1");
  const empty =
    !sheet["!ref"] || (range.e.r === 0 && range.e.c === 0 && (!sheet.A1 || sheet.A1.t === "z"));
  const rows = empty ? 0 : Math.min(range.e.r + 1, SPREADSHEET_MAX_ROWS);
  const columns = empty ? 0 : Math.min(range.e.c + 1, SPREADSHEET_MAX_COLUMNS);
  return {
    rows,
    columns,
    limited: full.e.r + 1 > SPREADSHEET_MAX_ROWS || full.e.c + 1 > SPREADSHEET_MAX_COLUMNS,
  };
}

export function spreadsheetCell(sheet: WorkSheet, row: number, column: number) {
  const address = utils.encode_cell({ r: row, c: column });
  const cell = sheet[address] as CellObject | undefined;
  const formula = cell?.f ? `=${cell.f}` : null;
  const text = cell?.w ?? (cell?.v === undefined ? (formula ?? "") : utils.format_cell(cell));
  return { address, text, formula };
}

export function spreadsheetColumn(column: number): string {
  return utils.encode_col(column);
}

export function spreadsheetColumnWidth(sheet: WorkSheet, column: number): number {
  const info = sheet["!cols"]?.[column];
  const width = info?.wpx ?? (info?.wch === undefined ? 112 : info.wch * 7 + 5);
  return Number.isFinite(width) ? Math.max(64, Math.min(600, width)) : 112;
}

export function spreadsheetCellPresentation(sheet: WorkSheet, row: number, column: number) {
  const cell = sheet[utils.encode_cell({ r: row, c: column })] as CellObject | undefined;
  const style = cell?.s as { patternType?: string; fgColor?: { rgb?: string } } | undefined;
  const rgb = style?.patternType === "solid" ? style.fgColor?.rgb : undefined;
  const fill = rgb && /^(?:[a-f\d]{6}|[a-f\d]{8})$/i.test(rgb) ? `#${rgb.slice(-6)}` : undefined;
  return { fill, numeric: cell?.t === "n" };
}
