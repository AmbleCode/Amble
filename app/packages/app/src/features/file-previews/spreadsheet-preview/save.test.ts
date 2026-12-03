/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const directories: FakeDirectory[] = [];
const files: FakeFile[] = [];
class FakeDirectory {
  exists = false;
  readonly uri: string;
  create = vi.fn(() => {
    this.exists = true;
  });
  delete = vi.fn(() => {
    this.exists = false;
  });
  constructor(root: string, name: string) {
    this.uri = `${root}/${name}`;
    directories.push(this);
  }
}
class FakeFile {
  readonly uri: string;
  bytes: Uint8Array | null = null;
  write = vi.fn((bytes: Uint8Array) => {
    this.bytes = Uint8Array.from(bytes);
  });
  constructor(directory: FakeDirectory, name: string) {
    this.uri = `${directory.uri}/${name}`;
    files.push(this);
  }
}
const sharing = {
  isAvailableAsync: vi.fn(async () => true),
  shareAsync: vi.fn(async (_uri: string, _options: object) => {}),
};
beforeEach(() => {
  vi.resetModules();
  directories.length = 0;
  files.length = 0;
  sharing.isAvailableAsync.mockReset().mockResolvedValue(true);
  sharing.shareAsync.mockReset().mockResolvedValue(undefined);
  vi.doMock("expo-file-system", () => ({
    Directory: FakeDirectory,
    File: FakeFile,
    Paths: { cache: "file:///cache" },
  }));
  vi.doMock("expo-sharing", () => sharing);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.doUnmock("expo-file-system");
  vi.doUnmock("expo-sharing");
  vi.doUnmock("@/constants/platform");
});
async function adapter(isWeb = false) {
  vi.doMock("@/constants/platform", () => ({ isWeb }));
  return await import("./save");
}
const original = Uint8Array.from([0x50, 0x4b, 0x00, 0xff, 0x01]);

describe("spreadsheet saving to the viewing device", () => {
  it("uses the document basename and original format", async () => {
    const { spreadsheetDownloadName, spreadsheetMime } = await adapter();
    expect(spreadsheetDownloadName("C:\\private\\Budget.xlsx")).toBe("Budget.xlsx");
    expect(spreadsheetDownloadName("/project/output/report.csv")).toBe("report.csv");
    expect(spreadsheetDownloadName("unsafe:name.xlsm")).toBe("unsafe_name.xlsm");
    expect(spreadsheetDownloadName("bad\u0001name.xlsx")).toBe("bad_name.xlsx");
    expect(spreadsheetMime("Budget.XLSX")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(spreadsheetMime("data.tsv")).toBe("text/tab-separated-values");
  });
  it("downloads unchanged bytes in a browser and releases the object URL", async () => {
    const { saveSpreadsheet } = await adapter(true);
    let blob!: Blob;
    const createObjectURL = vi.fn((value: Blob) => {
      blob = value;
      return "blob:spreadsheet";
    });
    const revokeObjectURL = vi.fn();
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL = createObjectURL;
        static revokeObjectURL = revokeObjectURL;
      },
    );
    let name = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function (this: HTMLAnchorElement) {
        name = this.download;
      },
    );
    vi.useFakeTimers();
    expect(await saveSpreadsheet(original, "/project/Budget.xlsx", () => true)).toBe("browser");
    expect(name).toBe("Budget.xlsx");
    expect(blob.type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    await vi.advanceTimersByTimeAsync(1000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:spreadsheet");
    vi.useRealTimers();
    const reader = new FileReader();
    const contents = new Promise<ArrayBuffer>((resolve) => {
      reader.addEventListener("load", () => resolve(reader.result as ArrayBuffer), { once: true });
    });
    reader.readAsArrayBuffer(blob);
    expect(new Uint8Array(await contents)).toEqual(original);
    expect(document.querySelector("a[download]")).toBeNull();
  });
  it("shares exact bytes with the original filename and cleans only its own cache directory", async () => {
    const { saveSpreadsheet } = await adapter();
    expect(await saveSpreadsheet(original, "/private/Budget.xlsx", () => true)).toBe("shared");
    expect(files[0].bytes).toEqual(original);
    expect(sharing.shareAsync).toHaveBeenCalledWith(expect.stringMatching(/\/Budget\.xlsx$/), {
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      dialogTitle: "Budget.xlsx",
    });
    expect(directories[0].delete).toHaveBeenCalledOnce();
    expect(directories[0].exists).toBe(false);
    await saveSpreadsheet(original, "Budget.xlsx", () => true);
    expect(directories[1].uri).not.toBe(directories[0].uri);
  });
  it("does not write or share after the file closes during native availability checking", async () => {
    let finish!: (value: boolean) => void;
    sharing.isAvailableAsync.mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        }),
    );
    const { saveSpreadsheet } = await adapter();
    let active = true;
    const pending = saveSpreadsheet(original, "Budget.xlsx", () => active);
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    active = false;
    finish(true);
    expect(await pending).toBeNull();
    expect(files).toEqual([]);
    expect(sharing.shareAsync).not.toHaveBeenCalled();
  });
  it("reports unavailable sharing without creating a file", async () => {
    sharing.isAvailableAsync.mockResolvedValueOnce(false);
    const { saveSpreadsheet } = await adapter();
    await expect(saveSpreadsheet(original, "Budget.xlsx", () => true)).rejects.toThrow(
      "SPREADSHEET_SAVE_UNAVAILABLE",
    );
    expect(directories).toEqual([]);
  });
  it("cleans the native cache when the OS sheet fails", async () => {
    sharing.shareAsync.mockRejectedValueOnce(new Error("private/path"));
    const { saveSpreadsheet } = await adapter();
    await expect(saveSpreadsheet(original, "Budget.xlsx", () => true)).rejects.toThrow();
    expect(directories[0].exists).toBe(false);
  });
  it("rejects oversized input and suppresses inactive exports", async () => {
    const { saveSpreadsheet } = await adapter();
    expect(await saveSpreadsheet(original, "Budget.xlsx", () => false)).toBeNull();
    await expect(
      saveSpreadsheet(new Uint8Array(8 * 1024 * 1024 + 1), "Budget.xlsx", () => true),
    ).rejects.toThrow("SPREADSHEET_TOO_LARGE");
    expect(files).toEqual([]);
  });
});
