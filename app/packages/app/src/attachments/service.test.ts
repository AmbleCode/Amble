// Modified by Amble Contributors. See app/MODIFICATIONS.md.
const sanitizer = vi.hoisted(() =>
  vi.fn(async (image: { data: string; mimeType: string }) => image),
);
const platform = vi.hoisted(() => ({ isWeb: true }));
vi.mock("@/constants/platform", () => ({
  get isWeb() {
    return platform.isWeb;
  },
}));
vi.mock("./image-sanitizer", () => ({ sanitizeImageForSend: sanitizer }));
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AttachmentMetadata, AttachmentStore, SaveAttachmentInput } from "@/attachments/types";
import { __setAttachmentStoreForTests } from "./store";
import {
  MAX_IMAGE_BYTES,
  MAX_IMAGE_SOURCE_BYTES,
  MAX_PREPARED_IMAGES_BYTES,
} from "./image-preparation";
import {
  encodeAttachmentsForSend,
  garbageCollectAttachments,
  holdSavedAttachments,
  persistAttachmentFromBytes,
  prepareImageAttachmentsForSend,
  uploadImageAttachments,
} from "./service";

function createAttachment(input: Partial<AttachmentMetadata> = {}): AttachmentMetadata {
  return {
    id: input.id ?? "att_1",
    mimeType: input.mimeType ?? "image/png",
    storageType: input.storageType ?? "web-indexeddb",
    storageKey: input.storageKey ?? "att_1",
    fileName: input.fileName,
    byteSize: input.byteSize,
    createdAt: input.createdAt ?? 1700000000000,
  };
}

function createRecordingStore(): AttachmentStore & {
  savedSources: SaveAttachmentInput[];
  releasedUrls: string[];
} {
  const savedSources: SaveAttachmentInput[] = [];
  const releasedUrls: string[] = [];

  return {
    storageType: "web-indexeddb",
    savedSources,
    releasedUrls,
    async save(input) {
      savedSources.push(input);
      return createAttachment({
        id: input.id,
        mimeType: input.mimeType,
        fileName: input.fileName,
        byteSize: 4,
      });
    },
    async encodeBase64({ attachment }) {
      return `${attachment.id}:base64`;
    },
    async readBytes({ attachment }) {
      return new TextEncoder().encode(`${attachment.id}:bytes`);
    },
    async resolvePreviewUrl({ attachment }) {
      return `blob:${attachment.id}`;
    },
    async releasePreviewUrl({ url }) {
      releasedUrls.push(url);
    },
    async delete() {},
    async garbageCollect() {},
  };
}

describe("attachment service", () => {
  afterEach(() => {
    __setAttachmentStoreForTests(null);
    sanitizer.mockClear();
    platform.isWeb = true;
  });

  it.each(["succeeds", "throws"])("releases saved images after a batch %s", async (outcome) => {
    const stored = new Set<string>();
    const store = createRecordingStore();
    __setAttachmentStoreForTests({
      ...store,
      async save(input) {
        const attachment = await store.save(input);
        stored.add(attachment.id);
        return attachment;
      },
      async garbageCollect({ referencedIds }) {
        for (const id of stored) {
          if (!referencedIds.has(id)) stored.delete(id);
        }
      },
    });
    const save = (id: string) =>
      persistAttachmentFromBytes({ id, bytes: new Uint8Array([1]), mimeType: "image/png" });
    const collect = () => garbageCollectAttachments({ referencedIds: new Set() });

    const batch = holdSavedAttachments(async () => {
      await save("first");
      await collect();
      expect(stored).toEqual(new Set(["first"]));
      await save("second");
      if (outcome === "throws") throw new Error("delivery failed");
    });
    if (outcome === "throws") {
      await expect(batch).rejects.toThrow("delivery failed");
    } else {
      await batch;
    }

    await save("later");
    await collect();
    expect(stored).toEqual(new Set());
  });

  it("persists raw bytes without requiring a base64 wrapper", async () => {
    const store = createRecordingStore();
    __setAttachmentStoreForTests(store);
    const bytes = new Uint8Array([0, 1, 2, 3]);

    const attachment = await persistAttachmentFromBytes({
      id: "att_bytes",
      bytes,
      mimeType: "image/png",
      fileName: "image.png",
    });

    expect(attachment).toEqual({
      id: "att_bytes",
      mimeType: "image/png",
      storageType: "web-indexeddb",
      storageKey: "att_1",
      fileName: "image.png",
      byteSize: 4,
      createdAt: 1700000000000,
    });
    expect(store.savedSources).toEqual([
      {
        id: "att_bytes",
        mimeType: "image/png",
        fileName: "image.png",
        source: { kind: "bytes", bytes },
      },
    ]);
  });

  it("keeps provider send output byte-compatible", async () => {
    const store = createRecordingStore();
    __setAttachmentStoreForTests(store);
    const attachment = createAttachment({ id: "att_send", mimeType: "image/jpeg" });

    await expect(encodeAttachmentsForSend([attachment])).resolves.toEqual([
      { data: "att_send:base64", mimeType: "image/jpeg" },
    ]);
  });

  it("rejects the entire send when one attachment cannot be read, retaining its source", async () => {
    const store = createRecordingStore();
    const deleted = vi.spyOn(store, "delete");
    store.encodeBase64 = async ({ attachment }) => {
      if (attachment.id === "missing") throw new Error("private path /secret/photo.jpg");
      return "encoded";
    };
    __setAttachmentStoreForTests(store);
    await expect(
      encodeAttachmentsForSend([createAttachment(), createAttachment({ id: "missing" })]),
    ).rejects.toThrow("IMAGE_ATTACHMENT_PREPARATION_FAILED");
    expect(deleted).not.toHaveBeenCalled();
  });

  it("rejects failed image decoding instead of sending a partial list", async () => {
    __setAttachmentStoreForTests(createRecordingStore());
    sanitizer.mockRejectedValueOnce(new Error("decoder details"));
    await expect(encodeAttachmentsForSend([createAttachment()])).rejects.toThrow(
      "IMAGE_ATTACHMENT_PREPARATION_FAILED",
    );
  });

  it("prepares larger originals with a share of the batch budget", async () => {
    __setAttachmentStoreForTests(createRecordingStore());
    const attachments = Array.from({ length: 4 }, (_, index) =>
      createAttachment({ id: `large-${index}`, byteSize: MAX_IMAGE_BYTES + 1 }),
    );
    await expect(encodeAttachmentsForSend(attachments)).resolves.toHaveLength(4);
    expect(sanitizer).toHaveBeenCalledWith(
      { data: "large-0:base64", mimeType: "image/png" },
      MAX_PREPARED_IMAGES_BYTES / 4,
    );
  });

  it("bounds source reads before allocating an oversized original", async () => {
    const store = createRecordingStore();
    const read = vi.spyOn(store, "encodeBase64");
    __setAttachmentStoreForTests(store);
    await expect(
      encodeAttachmentsForSend([createAttachment({ byteSize: MAX_IMAGE_SOURCE_BYTES + 1 })]),
    ).rejects.toThrow("IMAGE_ATTACHMENT_PREPARATION_FAILED");
    expect(read).not.toHaveBeenCalled();
  });

  it("lets a phone shrink a large original, within the same bounds as desktop", async () => {
    platform.isWeb = false;
    const store = createRecordingStore();
    const read = vi.spyOn(store, "encodeBase64");
    __setAttachmentStoreForTests(store);
    await expect(
      encodeAttachmentsForSend([createAttachment({ byteSize: MAX_IMAGE_SOURCE_BYTES + 1 })]),
    ).rejects.toThrow("IMAGE_ATTACHMENT_PREPARATION_FAILED");
    expect(read).not.toHaveBeenCalled();
    await expect(
      encodeAttachmentsForSend(
        Array.from({ length: 4 }, () => createAttachment({ byteSize: MAX_IMAGE_BYTES + 1 })),
      ),
    ).resolves.toHaveLength(4);
    expect(sanitizer).toHaveBeenCalledWith(
      { data: "att_1:base64", mimeType: "image/png" },
      MAX_PREPARED_IMAGES_BYTES / 4,
    );
  });

  it("does not collect an attachment persisted while garbage collection is starting", async () => {
    let releaseSave: () => void = () => undefined;
    let reportSaveStarted: () => void = () => undefined;
    const saveStarted = new Promise<void>((resolve) => {
      reportSaveStarted = resolve;
    });
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    const garbageCollections: string[][] = [];
    const store: AttachmentStore = {
      ...createRecordingStore(),
      async save(input) {
        reportSaveStarted();
        await saveGate;
        return createAttachment({ id: input.id });
      },
      async garbageCollect({ referencedIds }) {
        garbageCollections.push([...referencedIds]);
      },
    };
    __setAttachmentStoreForTests(store);

    const persist = persistAttachmentFromBytes({
      id: "assistant-preview",
      bytes: new Uint8Array([1, 2, 3]),
      mimeType: "image/png",
    });
    await saveStarted;
    const collect = garbageCollectAttachments({ referencedIds: new Set() });

    try {
      await Promise.resolve();
      expect(garbageCollections).toEqual([]);
    } finally {
      releaseSave();
      await Promise.all([persist, collect]);
    }

    expect(garbageCollections).toEqual([["assistant-preview"]]);
  });

  it("uploads the prepared rendition, never the stored original", async () => {
    const store = createRecordingStore();
    const readOriginal = vi.spyOn(store, "readBytes");
    store.encodeBase64 = async () => btoa("original with location");
    __setAttachmentStoreForTests(store);
    sanitizer.mockResolvedValueOnce({ data: btoa("clean"), mimeType: "image/png" });
    const sent: Array<{ fileName: string; mimeType: string; text: string }> = [];

    await uploadImageAttachments({
      client: {
        uploadFile: async (input) => {
          sent.push({
            fileName: input.fileName,
            mimeType: input.mimeType,
            text: new TextDecoder().decode(input.bytes),
          });
          return {
            requestId: "req",
            file: {
              type: "uploaded_file" as const,
              id: "upload",
              fileName: input.fileName,
              mimeType: input.mimeType,
              size: input.bytes.byteLength,
              path: "/uploads/upload",
            },
            error: null,
          };
        },
      },
      images: [createAttachment({ fileName: "holiday.jpg", mimeType: "image/jpeg" })],
    });

    expect(sent).toEqual([{ fileName: "holiday.png", mimeType: "image/png", text: "clean" }]);
    expect(readOriginal).not.toHaveBeenCalled();
  });

  it("uploads nothing when an image cannot be prepared", async () => {
    __setAttachmentStoreForTests(createRecordingStore());
    sanitizer.mockRejectedValueOnce(new Error("decoder details"));
    const uploadFile = vi.fn();

    await expect(
      uploadImageAttachments({ client: { uploadFile }, images: [createAttachment()] }),
    ).rejects.toThrow("IMAGE_ATTACHMENT_PREPARATION_FAILED");
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("uploads image attachments sequentially via uploadFile without inlining base64", async () => {
    const store = createRecordingStore();
    store.encodeBase64 = async ({ attachment }) => btoa(`${attachment.id}:bytes`);
    __setAttachmentStoreForTests(store);

    const events: string[] = [];
    const firstGate = (() => {
      let release: () => void = () => {};
      const promise = new Promise<void>((resolve) => {
        release = resolve;
      });
      return { promise, release };
    })();
    const client = {
      uploadFile: async (input: { fileName: string; mimeType: string; bytes: Uint8Array }) => {
        events.push(`start:${input.fileName}`);
        if (input.fileName === "first.jpg") {
          await firstGate.promise;
        }
        events.push(`end:${input.fileName}`);
        return {
          requestId: `req-${input.fileName}`,
          file: {
            type: "uploaded_file" as const,
            id: `upload_${input.fileName}`,
            fileName: input.fileName,
            mimeType: input.mimeType,
            size: input.bytes.byteLength,
            path: `/home/user/.paseo/uploads/upload_${input.fileName}/${input.fileName}`,
          },
          error: null,
        };
      },
    };

    const uploadPromise = uploadImageAttachments({
      client,
      images: [
        createAttachment({ id: "img-1", fileName: "first.jpg", mimeType: "image/jpeg" }),
        createAttachment({ id: "img-2", fileName: "second.png", mimeType: "image/png" }),
      ],
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    // Second photo must NOT start uploading until first photo's response has resolved.
    expect(events).toEqual(["start:first.jpg"]);
    firstGate.release();

    const uploaded = await uploadPromise;
    expect(events).toEqual([
      "start:first.jpg",
      "end:first.jpg",
      "start:second.png",
      "end:second.png",
    ]);
    expect(uploaded).toEqual([
      {
        type: "uploaded_file",
        id: "upload_first.jpg",
        fileName: "first.jpg",
        mimeType: "image/jpeg",
        size: new TextEncoder().encode("img-1:bytes").byteLength,
        path: "/home/user/.paseo/uploads/upload_first.jpg/first.jpg",
        role: "image",
      },
      {
        type: "uploaded_file",
        id: "upload_second.png",
        fileName: "second.png",
        mimeType: "image/png",
        size: new TextEncoder().encode("img-2:bytes").byteLength,
        path: "/home/user/.paseo/uploads/upload_second.png/second.png",
        role: "image",
      },
    ]);
  });

  it("uses file.upload.request when daemon advertises uploadedImageAttachments and falls back to inline base64 images on legacy daemons", async () => {
    const store = createRecordingStore();
    store.encodeBase64 = async ({ attachment }) => btoa(`${attachment.id}:bytes`);
    __setAttachmentStoreForTests(store);
    const attachment = createAttachment({
      id: "img-compat",
      fileName: "photo.jpg",
      mimeType: "image/jpeg",
    });

    const uploadCalls: string[] = [];
    const modernClient = {
      getLastServerInfoMessage: () => ({ features: { uploadedImageAttachments: true } }),
      uploadFile: async (input: { fileName: string; mimeType: string; bytes: Uint8Array }) => {
        uploadCalls.push(input.fileName);
        return {
          requestId: "req-modern",
          file: {
            type: "uploaded_file" as const,
            id: "upload_photo",
            fileName: input.fileName,
            mimeType: input.mimeType,
            size: input.bytes.byteLength,
            path: "/home/user/.paseo/uploads/upload_photo/photo.jpg",
          },
          error: null,
        };
      },
    };

    const modernResult = await prepareImageAttachmentsForSend({
      client: modernClient,
      images: [attachment],
    });
    expect(uploadCalls).toEqual(["photo.jpg"]);
    expect(modernResult).toEqual({
      attachments: [
        {
          type: "uploaded_file",
          id: "upload_photo",
          fileName: "photo.jpg",
          mimeType: "image/jpeg",
          size: new TextEncoder().encode("img-compat:bytes").byteLength,
          path: "/home/user/.paseo/uploads/upload_photo/photo.jpg",
          role: "image",
        },
      ],
    });

    const legacyUploadCalls: string[] = [];
    const legacyClient = {
      getLastServerInfoMessage: () => ({ features: {} }),
      uploadFile: async (input: { fileName: string }) => {
        legacyUploadCalls.push(input.fileName);
        throw new Error("uploadFile must not be called for legacy daemon image sends");
      },
    };

    const legacyResult = await prepareImageAttachmentsForSend({
      client: legacyClient,
      images: [attachment],
    });
    expect(legacyUploadCalls).toEqual([]);
    expect(legacyResult).toEqual({
      images: [{ data: btoa("img-compat:bytes"), mimeType: "image/jpeg" }],
    });
  });
});
