import { describe, expect, it, vi } from "vitest";
import { shareNativeFile } from "./native-share";

describe("native file share sheets", () => {
  it("serializes different file owners and preserves Android MIME and iOS share options", async () => {
    let finish!: () => void;
    const download = {
      shareAsync: vi.fn(() => new Promise<void>((resolve) => (finish = resolve))),
    };
    const exportFile = { shareAsync: vi.fn(async () => {}) };
    const spreadsheet = shareNativeFile(
      download,
      "file:///cache/report.xlsx",
      {
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        dialogTitle: "report.xlsx",
      },
      () => true,
    );
    const archive = shareNativeFile(
      exportFile,
      "file:///cache/report.zip",
      { mimeType: "application/zip", UTI: "public.zip-archive" },
      () => true,
    );
    await vi.waitFor(() => expect(download.shareAsync).toHaveBeenCalledOnce());
    expect(exportFile.shareAsync).not.toHaveBeenCalled();
    finish();
    await expect(spreadsheet).resolves.toBe(true);
    await expect(archive).resolves.toBe(true);
    expect(download.shareAsync).toHaveBeenCalledWith("file:///cache/report.xlsx", {
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      dialogTitle: "report.xlsx",
    });
    expect(exportFile.shareAsync).toHaveBeenCalledWith("file:///cache/report.zip", {
      mimeType: "application/zip",
      UTI: "public.zip-archive",
    });
  });

  it("skips a queued request whose view was closed and continues after a failed sheet", async () => {
    let fail!: (error: Error) => void;
    const port = {
      shareAsync: vi
        .fn<Parameters<typeof shareNativeFile>[0]["shareAsync"]>()
        .mockImplementationOnce(() => new Promise<void>((_resolve, reject) => (fail = reject)))
        .mockResolvedValue(undefined),
    };
    let active = true;
    const first = shareNativeFile(port, "file:///cache/first.pdf", {}, () => true);
    const dismissed = shareNativeFile(port, "file:///cache/dismissed.pdf", {}, () => active);
    const next = shareNativeFile(port, "file:///cache/next.pdf", {}, () => true);
    const failed = expect(first).rejects.toThrow("native failure");
    await vi.waitFor(() => expect(port.shareAsync).toHaveBeenCalledOnce());
    active = false;
    fail(new Error("native failure"));
    await failed;
    await expect(dismissed).resolves.toBe(false);
    await expect(next).resolves.toBe(true);
    expect(port.shareAsync.mock.calls.map(([uri]) => uri)).toEqual([
      "file:///cache/first.pdf",
      "file:///cache/next.pdf",
    ]);
  });
});
