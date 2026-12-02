import { expect, test, vi } from "vitest";
import { sha256 } from "@noble/hashes/sha2.js";
import { prepareBuildSave, transferBuildFile, BUILD_BLOB_LIMIT } from "./build-download-transfer";
const bytes = new Uint8Array([1, 2, 3, 4]);
const file = {
  fileId: "a".repeat(64),
  name: "output/team.zip",
  size: 4,
  sha256: Array.from(sha256(bytes), (value) => value.toString(16).padStart(2, "0")).join(""),
};
test("stream save selects synchronously and commits verified fixture bytes", async () => {
  const received: number[] = [];
  const sink = {
    write: vi.fn(async (chunk: Uint8Array) => {
      received.push(...chunk);
    }),
    close: vi.fn(async () => undefined),
    abort: vi.fn(async () => undefined),
  };
  const picker = vi.fn(async () => ({ createWritable: async () => sink }));
  Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: picker });
  try {
    const saving = prepareBuildSave(file);
    expect(picker).toHaveBeenCalledWith({ suggestedName: "team.zip" });
    const prepared = await saving;
    const source = {
      releaseId: "r",
      close: vi.fn(async () => undefined),
      read: async () => ({
        releaseId: "r",
        fileId: file.fileId,
        offset: 0,
        totalBytes: 4,
        dataBase64: "AQIDBA==",
      }),
    };
    await transferBuildFile(source, file, prepared.sink, new AbortController().signal);
    expect(received).toEqual([1, 2, 3, 4]);
    expect(sink.close).toHaveBeenCalledOnce();
    expect(prepared.result).toBe("Saved");
  } finally {
    delete (window as Window & { showSaveFilePicker?: unknown }).showSaveFilePicker;
  }
});
test("unsupported streaming browser refuses a file above the documented Blob limit", async () => {
  await expect(prepareBuildSave({ ...file, size: BUILD_BLOB_LIMIT + 1 })).rejects.toThrow("16 MiB");
});
test("picker cancellation stays a cancellation before network transfer", async () => {
  Object.defineProperty(window, "showSaveFilePicker", {
    configurable: true,
    value: () => Promise.reject(new DOMException("Canceled", "AbortError")),
  });
  try {
    await expect(prepareBuildSave(file)).rejects.toMatchObject({ name: "AbortError" });
  } finally {
    delete (window as Window & { showSaveFilePicker?: unknown }).showSaveFilePicker;
  }
});
