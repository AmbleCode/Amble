/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const files: FakeFile[] = [];
class FakeFile {
  readonly uri: string;
  exists = false;
  write = vi.fn((bytes: Uint8Array) => {
    this.bytes = Uint8Array.from(bytes);
    this.exists = true;
  });
  delete = vi.fn(() => {
    this.exists = false;
  });
  bytes: Uint8Array | null = null;
  constructor(directory: string, name: string) {
    this.uri = `${directory}/${name}`;
    files.push(this);
  }
}
const sharing = {
  isAvailableAsync: vi.fn(async () => true),
  shareAsync: vi.fn(async (_uri: string, _options: object) => undefined),
};
const fileSystem = { File: FakeFile, Paths: { cache: "file:///test-cache" } };

beforeEach(() => {
  vi.resetModules();
  files.splice(0);
  sharing.isAvailableAsync.mockReset().mockResolvedValue(true);
  sharing.shareAsync.mockReset().mockResolvedValue(undefined);
  vi.doMock("expo-file-system", () => fileSystem);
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
  return (await import("./export")).saveReviewArchive;
}

describe("native review export lifecycle", () => {
  it("does not open sharing or write when the scope is already inactive", async () => {
    const save = await adapter();
    await save(Uint8Array.from([1, 2]), () => false);
    expect(sharing.isAvailableAsync).not.toHaveBeenCalled();
    expect(sharing.shareAsync).not.toHaveBeenCalled();
    expect(files).toEqual([]);
  });

  it("suppresses a native export whose module load finishes after the scope closes", async () => {
    let finishModule!: (value: typeof fileSystem) => void;
    vi.doMock(
      "expo-file-system",
      () =>
        new Promise((resolve) => {
          finishModule = resolve;
        }),
    );
    const save = await adapter();
    let active = true;
    const pending = save(Uint8Array.from([1, 2]), () => active);
    await vi.waitFor(() => expect(finishModule).toBeTypeOf("function"));
    active = false;
    finishModule(fileSystem);
    await pending;
    expect(sharing.isAvailableAsync).not.toHaveBeenCalled();
    expect(sharing.shareAsync).not.toHaveBeenCalled();
    expect(files).toEqual([]);
  });

  it("rechecks activity after delayed OS-sharing availability before writing or sharing", async () => {
    let finishAvailability!: (value: boolean) => void;
    sharing.isAvailableAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishAvailability = resolve;
        }),
    );
    const save = await adapter();
    let active = true;
    const pending = save(Uint8Array.from([1, 2]), () => active);
    await vi.waitFor(() => expect(sharing.isAvailableAsync).toHaveBeenCalledOnce());
    active = false;
    finishAvailability(true);
    await pending;
    expect(sharing.shareAsync).not.toHaveBeenCalled();
    expect(files).toEqual([]);
  });

  it("reports unavailable sharing without leaving an archive in cache", async () => {
    sharing.isAvailableAsync.mockResolvedValueOnce(false);
    const save = await adapter();
    await expect(save(Uint8Array.from([1]), () => true)).rejects.toThrow(
      "REVIEW_EXPORT_UNAVAILABLE",
    );
    expect(sharing.shareAsync).not.toHaveBeenCalled();
    expect(files).toEqual([]);
  });

  it("isolates simultaneous same-day exports and cleans only the completed packet", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_234);
    vi.spyOn(Math, "random").mockReturnValueOnce(0.25).mockReturnValueOnce(0.5);
    let finishFirst!: () => void;
    let finishSecond!: () => void;
    sharing.shareAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishFirst = () => resolve(undefined);
        }),
    );
    sharing.shareAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishSecond = () => resolve(undefined);
        }),
    );
    const save = await adapter();
    const first = save(Uint8Array.from([1, 2]), () => true);
    await vi.waitFor(() => expect(sharing.shareAsync).toHaveBeenCalledOnce());
    const second = save(Uint8Array.from([3, 4]), () => true);
    // A second export retains its own bytes while the first OS sheet is open.
    await vi.waitFor(() => expect(files).toHaveLength(2));
    expect(sharing.shareAsync).toHaveBeenCalledOnce();
    expect(files).toHaveLength(2);
    expect(files[0]!.uri).not.toBe(files[1]!.uri);
    expect(files[0]!.bytes).toEqual(Uint8Array.from([1, 2]));
    expect(files[1]!.bytes).toEqual(Uint8Array.from([3, 4]));
    expect(sharing.shareAsync.mock.calls[0]).toEqual([
      files[0]!.uri,
      { mimeType: "application/zip", UTI: "public.zip-archive" },
    ]);
    finishFirst();
    await first;
    await vi.waitFor(() => expect(sharing.shareAsync).toHaveBeenCalledTimes(2));
    expect(files[0]!.exists).toBe(false);
    expect(files[1]!.exists).toBe(true);
    finishSecond();
    await second;
    expect(files[0]!.delete).toHaveBeenCalledOnce();
    expect(files[1]!.delete).toHaveBeenCalledOnce();
  });

  it("removes the cache file when the OS share operation fails", async () => {
    sharing.shareAsync.mockRejectedValueOnce(new Error("native share failed"));
    const save = await adapter();
    await expect(save(Uint8Array.from([1, 2]), () => true)).rejects.toThrow("native share failed");
    expect(files).toHaveLength(1);
    expect(files[0]!.exists).toBe(false);
    expect(files[0]!.delete).toHaveBeenCalledOnce();
  });

  it("removes a partially written cache file when writing fails", async () => {
    class FailedWriteFile extends FakeFile {
      override write = vi.fn((_bytes: Uint8Array): void => {
        this.exists = true;
        throw new Error("cache is full");
      });
    }
    vi.doMock("expo-file-system", () => ({ ...fileSystem, File: FailedWriteFile }));
    const save = await adapter();
    await expect(save(Uint8Array.from([1, 2]), () => true)).rejects.toThrow("cache is full");
    expect(sharing.shareAsync).not.toHaveBeenCalled();
    expect(files[0]!.exists).toBe(false);
    expect(files[0]!.delete).toHaveBeenCalledOnce();
  });
});

describe("web review export lifecycle", () => {
  function webObjects() {
    const createObjectURL = vi.fn((_blob: Blob) => "blob:review-archive");
    const revokeObjectURL = vi.fn((_url: string) => undefined);
    const OriginalURL = URL;
    class BrowserURL extends OriginalURL {
      static override createObjectURL = (value: Parameters<typeof URL.createObjectURL>[0]) =>
        createObjectURL(value as Blob);
      static override revokeObjectURL = revokeObjectURL;
    }
    vi.stubGlobal("URL", BrowserURL);
    const downloads: { href: string; name: string; connected: boolean }[] = [];
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloads.push({ href: this.href, name: this.download, connected: this.isConnected });
      });
    return { createObjectURL, revokeObjectURL, click, downloads };
  }

  it("creates no download, URL or delayed cleanup for an inactive surface", async () => {
    vi.useFakeTimers();
    const objects = webObjects();
    const save = await adapter(true);
    await save(Uint8Array.from([1, 2]), () => false);
    expect(objects.createObjectURL).not.toHaveBeenCalled();
    expect(objects.click).not.toHaveBeenCalled();
    expect(document.querySelector("a")).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("downloads only the supplied byte range, removes its anchor and revokes its URL", async () => {
    vi.useFakeTimers();
    const objects = webObjects();
    const save = await adapter(true);
    const source = Uint8Array.from([99, 1, 2, 88]);
    await save(source.subarray(1, 3), () => true);
    expect(objects.createObjectURL).toHaveBeenCalledOnce();
    const blob = objects.createObjectURL.mock.calls[0]![0];
    expect(blob.size).toBe(2);
    expect(blob.type).toBe("application/zip");
    expect(objects.downloads).toEqual([
      {
        href: "blob:review-archive",
        name: expect.stringMatching(/^amble-review-\d{4}-\d{2}-\d{2}\.zip$/u),
        connected: true,
      },
    ]);
    expect(document.querySelector("a")).toBeNull();
    expect(objects.revokeObjectURL).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(objects.revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:review-archive");
  });
});
