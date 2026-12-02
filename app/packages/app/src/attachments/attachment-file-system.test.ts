import { beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => {
  const state = {
    files: new Map<string, { size: number; base64: string }>(),
    directories: new Set<string>(),
    written: new Map<string, Uint8Array>(),
  };
  return {
    state,
    getInfoAsync: vi.fn(async () => {
      throw new Error("legacy getInfoAsync must not be used");
    }),
    readAsStringAsync: vi.fn(async () => {
      throw new Error("legacy readAsStringAsync must not be used");
    }),
  };
});

vi.mock("expo-file-system", () => {
  class File {
    constructor(readonly uri: string) {
      // Matches the native validatePath: a directory path is not a valid file.
      if (native.state.directories.has(uri))
        throw new Error("tried to create a file with a directory path");
    }
    get exists() {
      return native.state.files.has(this.uri);
    }
    get size() {
      return native.state.files.get(this.uri)?.size ?? 0;
    }
    async base64() {
      const file = native.state.files.get(this.uri);
      if (!file) throw new Error("file does not exist");
      return file.base64;
    }
    write(bytes: Uint8Array) {
      native.state.written.set(this.uri, bytes);
    }
  }
  class Directory {
    constructor(readonly uri: string) {}
    get exists() {
      return native.state.directories.has(this.uri);
    }
  }
  return { File, Directory };
});
vi.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  getInfoAsync: native.getInfoAsync,
  readAsStringAsync: native.readAsStringAsync,
  makeDirectoryAsync: vi.fn(async (uri: string) => {
    native.state.directories.add(uri);
  }),
  copyAsync: vi.fn(),
  deleteAsync: vi.fn(),
  readDirectoryAsync: vi.fn(),
}));

import { createExpoAttachmentFileSystem } from "./attachment-file-system";
import { createLocalFileAttachmentStore } from "./local-file-attachment-store";

beforeEach(() => {
  native.state.files.clear();
  native.state.directories.clear();
  native.state.written.clear();
  vi.clearAllMocks();
});

describe("expo attachment file system", () => {
  it("reports an existing file with its size without the legacy getInfoAsync", async () => {
    native.state.files.set("file:///cache/a.png", { size: 42, base64: "AAAA" });
    await expect(createExpoAttachmentFileSystem().getInfo("file:///cache/a.png")).resolves.toEqual({
      exists: true,
      isDirectory: false,
      size: 42,
    });
    expect(native.getInfoAsync).not.toHaveBeenCalled();
  });

  it("reports a directory even though the path is not a valid file", async () => {
    native.state.directories.add("file:///cache/dir");
    await expect(createExpoAttachmentFileSystem().getInfo("file:///cache/dir")).resolves.toEqual({
      exists: true,
      isDirectory: true,
      size: null,
    });
  });

  it("reports a missing path", async () => {
    await expect(createExpoAttachmentFileSystem().getInfo("file:///cache/none")).resolves.toEqual({
      exists: false,
    });
  });

  it("treats a path the native layer rejects as missing", async () => {
    await expect(createExpoAttachmentFileSystem().getInfo("content://not-a-file")).resolves.toEqual(
      {
        exists: false,
      },
    );
  });

  it("reads a file as base64 through the file API", async () => {
    native.state.files.set("file:///cache/a.png", { size: 3, base64: "AQID" });
    await expect(
      createExpoAttachmentFileSystem().readAsBase64("file:///cache/a.png"),
    ).resolves.toBe("AQID");
    expect(native.readAsStringAsync).not.toHaveBeenCalled();
  });

  it("still surfaces a failure to read a missing file", async () => {
    await expect(
      createExpoAttachmentFileSystem().readAsBase64("file:///cache/none"),
    ).rejects.toThrow("file does not exist");
  });

  it("saves an attachment: creates the directory, writes the bytes and reports the size", async () => {
    const fileSystem = createExpoAttachmentFileSystem();
    const writeBytes = fileSystem.writeBytes.bind(fileSystem);
    fileSystem.writeBytes = async (uri, bytes) => {
      await writeBytes(uri, bytes);
      native.state.files.set(uri, { size: bytes.byteLength, base64: "AAEC" });
    };
    const store = createLocalFileAttachmentStore({
      storageType: "native-file",
      baseDirectoryName: "preview-assets",
      fileSystem,
      resolvePreviewUrl: async (attachment) => attachment.storageKey,
    });

    const attachment = await store.save({
      id: "photo",
      fileName: "photo.png",
      source: { kind: "data_url", dataUrl: "data:image/png;base64,AAEC" },
    });

    expect([...native.state.directories]).toEqual(["file:///cache/preview-assets/"]);
    expect(native.state.written.get("file:///cache/preview-assets/photo.png")).toEqual(
      new Uint8Array([0, 1, 2]),
    );
    expect(attachment).toMatchObject({ id: "photo", fileName: "photo.png", byteSize: 3 });
    expect(native.getInfoAsync).not.toHaveBeenCalled();
  });
});
