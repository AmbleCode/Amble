import { expect, test, vi } from "vitest";
import { utils, write as writeWorkbook } from "xlsx";
import type { FileReadResult } from "@getpaseo/client/internal/daemon-client";
import type { FileWriteResult } from "@getpaseo/protocol/messages";
import { SpreadsheetEditorModel } from "./editor-model";
import { readSpreadsheet } from "./model";

function file(revision = "v1"): FileReadResult {
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet([["Original", 12]]), "Budget");
  const bytes = new Uint8Array(writeWorkbook(book, { type: "array", bookType: "xlsx" }));
  return {
    bytes,
    size: bytes.length,
    revision,
    modifiedAt: "now",
    kind: "binary",
    mime: "application/octet-stream",
    path: "budget.xlsx",
  };
}
test("saves edited bytes with the original revision and suppresses duplicate submission", async () => {
  let finish!: (r: FileWriteResult) => void;
  const write = vi.fn<(bytes: Uint8Array, baseline: FileReadResult) => Promise<FileWriteResult>>(
    () =>
      new Promise<FileWriteResult>((resolve) => {
        finish = resolve;
      }),
  );
  const session = { write },
    original = file();
  const model = new SpreadsheetEditorModel(original, "budget.xlsx", session);
  model.setSession(session, true);
  model.edit("Budget", "B1", "29");
  const saved = model.save();
  await model.save();
  expect(write).toHaveBeenCalledTimes(1);
  expect(readSpreadsheet(write.mock.calls[0][0], "budget.xlsx").workbook.Sheets.Budget.B1.v).toBe(
    29,
  );
  expect(write.mock.calls[0][1]).toBe(original);
  finish({ status: "written", size: original.size, revision: "v2", modifiedAt: "later" });
  await saved;
  expect(model.getSnapshot().modified).toBe(false);
});
test("retains invalid, denied and conflicting edits; refreshed bytes do not erase drafts", async () => {
  const write = vi.fn(
    async (): Promise<FileWriteResult> => ({
      status: "error",
      error: "denied secret host path",
    }),
  );
  const session = { write },
    model = new SpreadsheetEditorModel(file(), "budget.xlsx", session);
  model.setSession(session, true);
  model.edit("Budget", "B1", "=");
  await model.save();
  expect(write).not.toHaveBeenCalled();
  expect(model.input("Budget", "B1")).toBe("=");
  model.edit("Budget", "B1", "20");
  await model.save();
  expect(model.getSnapshot()).toMatchObject({ modified: true, error: "SPREADSHEET_WRITE_FAILED" });
  model.observe(file("v3"));
  await model.save();
  expect(write).toHaveBeenCalledTimes(1);
  expect(model.getSnapshot().conflict).toBe(true);
  expect(model.input("Budget", "B1")).toBe("20");
  model.reload(file("v3"));
  expect(model.getSnapshot().modified).toBe(false);
});
test("hidden/disposed owners cannot save or accept a late result", async () => {
  let finish!: (r: FileWriteResult) => void;
  const session = {
    write: vi.fn(
      () =>
        new Promise<FileWriteResult>((resolve) => {
          finish = resolve;
        }),
    ),
  };
  const model = new SpreadsheetEditorModel(file(), "budget.xlsx", session);
  model.setSession(session, true);
  model.edit("Budget", "B1", "20");
  model.setSession(session, false);
  await model.save();
  expect(session.write).not.toHaveBeenCalled();
  model.setSession(session, true);
  const saved = model.save();
  model.dispose();
  finish({ status: "error", error: "denied" });
  await saved;
  expect(model.getSnapshot().modified).toBe(true);
});
