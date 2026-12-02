export const SPREADSHEET_MAX_BYTES = 8 * 1024 * 1024;
const extensions = new Set(["xlsx", "xls", "xlsm", "xlsb", "numbers", "ods", "csv", "tsv"]);

export function isSpreadsheetFilePath(path: string): boolean {
  return extensions.has(path.split(".").at(-1)?.toLowerCase() ?? "");
}

const mimeExtensions: Record<string, string> = {
  "application/vnd.apple.numbers": "numbers",
  "application/vnd.ms-excel.sheet.binary.macroenabled.12": "xlsb",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-excel.sheet.macroenabled.12": "xlsm",
  "application/vnd.oasis.opendocument.spreadsheet": "ods",
  "text/csv": "csv",
  "text/tab-separated-values": "tsv",
};

/** Decoder hint only; display, downloads and XLSX edit eligibility keep the original name. */
export function spreadsheetPreviewName(fileName: string, mimeType: string): string {
  if (isSpreadsheetFilePath(fileName)) return fileName;
  const extension = mimeExtensions[mimeType.split(";", 1)[0]?.trim().toLowerCase() ?? ""];
  return extension ? `${fileName}.${extension}` : fileName;
}
