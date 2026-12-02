import { expect, it, vi } from "vitest";
import { zipSync } from "fflate";
import { readSpreadsheet } from "./model";
const reader = vi.hoisted(() => vi.fn());
vi.mock("xlsx", async (original) => ({
  ...(await original<typeof import("xlsx")>()),
  read: reader,
}));

it.each(["xlsx", "xlsm", "xlsb", "ods", "numbers"])(
  "rejects NUL-normalized Numbers wrappers under %s before decoder dispatch",
  (extension) => {
    reader.mockClear();
    reader.mockReturnValue({ SheetNames: ["Sheet"], Sheets: { Sheet: {} } });
    const inner = zipSync({ "Document.iwa": new Uint8Array([0, 5, 0, 0, 255, 255, 255, 255, 7]) });
    const bytes = zipSync({ "Index\0.zip": inner });
    expect(() => readSpreadsheet(bytes, `renamed.${extension}`)).toThrow("SPREADSHEET_LOAD_FAILED");
    expect(reader).not.toHaveBeenCalled();
  },
);
