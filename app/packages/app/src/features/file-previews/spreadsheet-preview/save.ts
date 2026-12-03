import {
  deviceFileName,
  DeviceFileSaveError,
  saveFileToDevice,
} from "@/features/file-previews/device-file-save";
import { SPREADSHEET_MAX_BYTES } from "./formats";

export function spreadsheetDownloadName(filename: string): string {
  return deviceFileName(filename, "spreadsheet.xlsx");
}

export function spreadsheetMime(filename: string): string {
  switch (filename.split(".").at(-1)?.toLowerCase()) {
    case "xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case "xlsm":
      return "application/vnd.ms-excel.sheet.macroEnabled.12";
    case "xls":
      return "application/vnd.ms-excel";
    case "ods":
      return "application/vnd.oasis.opendocument.spreadsheet";
    case "csv":
      return "text/csv";
    case "tsv":
      return "text/tab-separated-values";
    default:
      return "application/octet-stream";
  }
}

/** Save the original authorized bytes on this device, without a second host request. */
export async function saveSpreadsheet(
  bytes: Uint8Array,
  filename: string,
  isActive: () => boolean,
): Promise<"browser" | "shared" | null> {
  try {
    return await saveFileToDevice(bytes, filename, {
      isActive,
      maximumBytes: SPREADSHEET_MAX_BYTES,
      fallbackName: "spreadsheet.xlsx",
      mimeType: spreadsheetMime(spreadsheetDownloadName(filename)),
    });
  } catch (error) {
    if (error instanceof DeviceFileSaveError)
      throw new Error(
        error.code === "DEVICE_FILE_TOO_LARGE"
          ? "SPREADSHEET_TOO_LARGE"
          : "SPREADSHEET_SAVE_UNAVAILABLE",
        { cause: error },
      );
    throw error;
  }
}
