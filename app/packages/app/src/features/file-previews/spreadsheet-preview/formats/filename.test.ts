import { expect, it } from "vitest";
import { spreadsheetPreviewName } from "./index";

it("recovers Numbers and XLSB decoder hints without changing known filenames", () => {
  expect(spreadsheetPreviewName("Budget", "application/vnd.apple.numbers")).toBe("Budget.numbers");
  expect(
    spreadsheetPreviewName(
      "Budget.bin",
      "application/vnd.ms-excel.sheet.binary.macroenabled.12; charset=binary",
    ),
  ).toBe("Budget.bin.xlsb");
  expect(spreadsheetPreviewName("Budget.XLSB", "application/vnd.apple.numbers")).toBe(
    "Budget.XLSB",
  );
  expect(spreadsheetPreviewName("notes.csv", "application/vnd.apple.numbers")).toBe("notes.csv");
  expect(spreadsheetPreviewName("Budget", "application/octet-stream")).toBe("Budget");
});
