// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { sanitizeImageForSend } from "./image-sanitizer";
import {
  MAX_IMAGE_BYTES,
  MAX_IMAGE_SOURCE_BYTES,
  MAX_PREPARED_IMAGES_BYTES,
  imagePreparationError,
} from "./image-preparation";
import type { UploadedFileAttachment } from "@getpaseo/protocol/messages";
import {
  collectPinnedUploadAttachmentIds,
  collectRetainedAttachmentIds,
  collectSourcedAttachmentIds,
  retainAttachmentForGarbageCollection,
} from "@/attachments/gc-retention";
import { getAttachmentStore } from "@/attachments/store";
import type {
  AttachmentMetadata,
  FindAttachmentInput,
  SaveAttachmentInput,
} from "@/attachments/types";
import { defaultWorkspaceFileCache } from "@/attachments/workspace-file-cache";

const activePersistence = new Set<Promise<AttachmentMetadata>>();
const persistedDuringGarbageCollection = new Set<string>();
const openHolds = new Set<Array<() => void>>();
let pendingGarbageCollections = 0;
let garbageCollectionTail: Promise<void> = Promise.resolve();
let persistenceBarrier: Promise<void> | null = null;
let releasePersistenceBarrier: (() => void) | null = null;

async function waitForPersistenceBarrier(): Promise<void> {
  const barrier = persistenceBarrier;
  if (!barrier) {
    return;
  }
  await barrier;
  await waitForPersistenceBarrier();
}

async function persistAttachment(input: SaveAttachmentInput): Promise<AttachmentMetadata> {
  await waitForPersistenceBarrier();
  const pending = (async () => {
    const store = await getAttachmentStore();
    const attachment = await store.save(input);
    for (const releases of openHolds) {
      releases.push(retainAttachmentForGarbageCollection(attachment.id));
    }
    if (pendingGarbageCollections > 0) {
      persistedDuringGarbageCollection.add(attachment.id);
    }
    return attachment;
  })();
  activePersistence.add(pending);
  try {
    return await pending;
  } finally {
    activePersistence.delete(pending);
  }
}

export async function persistAttachmentFromBlob(input: {
  blob: Blob;
  mimeType?: string;
  fileName?: string | null;
  id?: string;
}): Promise<AttachmentMetadata> {
  return await persistAttachment({
    id: input.id,
    mimeType: input.mimeType,
    fileName: input.fileName,
    source: { kind: "blob", blob: input.blob },
  });
}

export async function persistAttachmentFromDataUrl(input: {
  dataUrl: string;
  mimeType?: string;
  fileName?: string | null;
  id?: string;
}): Promise<AttachmentMetadata> {
  return await persistAttachment({
    id: input.id,
    mimeType: input.mimeType,
    fileName: input.fileName,
    source: { kind: "data_url", dataUrl: input.dataUrl },
  });
}

export async function persistAttachmentFromBytes(input: {
  bytes: Uint8Array;
  mimeType?: string;
  fileName?: string | null;
  id?: string;
}): Promise<AttachmentMetadata> {
  return await persistAttachment({
    id: input.id,
    mimeType: input.mimeType,
    fileName: input.fileName,
    source: { kind: "bytes", bytes: input.bytes },
  });
}

export async function persistAttachmentFromFileUri(input: {
  uri: string;
  mimeType?: string;
  fileName?: string | null;
  id?: string;
  maxBytes?: number;
}): Promise<AttachmentMetadata> {
  return await persistAttachment({
    id: input.id,
    ...(input.maxBytes === undefined ? {} : { maxBytes: input.maxBytes }),
    mimeType: input.mimeType,
    fileName: input.fileName,
    source: { kind: "file_uri", uri: input.uri },
  });
}

/**
 * Keeps every attachment saved while `run` is pending. Nothing references a saved attachment until
 * it is in a draft, so a batch must add its attachments to the draft before `run` settles.
 */
export async function holdSavedAttachments<T>(run: () => Promise<T>): Promise<T> {
  const releases: Array<() => void> = [];
  openHolds.add(releases);
  try {
    return await run();
  } finally {
    openHolds.delete(releases);
    for (const release of releases) {
      release();
    }
  }
}

export async function withRetainedAttachments<T>(
  attachments: readonly AttachmentMetadata[] | undefined,
  run: () => Promise<T>,
): Promise<T> {
  if (!attachments || attachments.length === 0) {
    return await run();
  }
  const releases = attachments.map((attachment) =>
    retainAttachmentForGarbageCollection(attachment.id),
  );
  try {
    return await run();
  } finally {
    for (const release of releases) {
      release();
    }
  }
}

export async function encodeAttachmentsForSend(
  attachments: readonly AttachmentMetadata[] | undefined,
): Promise<Array<{ data: string; mimeType: string }> | undefined> {
  if (!attachments || attachments.length === 0) {
    return undefined;
  }

  return await withRetainedAttachments(attachments, async () => {
    try {
      const store = await getAttachmentStore();
      const encoded: Array<{ data: string; mimeType: string }> = [];
      let totalEncodedLength = 0;
      const imageBudget = Math.min(
        MAX_IMAGE_BYTES,
        Math.floor(MAX_PREPARED_IMAGES_BYTES / attachments.length),
      );
      // Sequential preparation limits concurrent decoder and PNG allocation pressure.
      for (const attachment of attachments) {
        if ((attachment.byteSize ?? 0) > MAX_IMAGE_SOURCE_BYTES) throw imagePreparationError();
        const data = await store.encodeBase64({ attachment });
        const prepared = await sanitizeImageForSend(
          { data, mimeType: attachment.mimeType },
          imageBudget,
        );
        totalEncodedLength += prepared.data.length;
        if (totalEncodedLength > Math.ceil(MAX_PREPARED_IMAGES_BYTES / 3) * 4)
          throw imagePreparationError();
        encoded.push(prepared);
      }
      return encoded;
    } catch {
      throw imagePreparationError();
    }
  });
}

const DEFAULT_UPLOAD_EXTENSION_BY_MIME: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
};

/** The uploaded rendition can differ from the source format, so the name follows its type. */
function resolveUploadedImageFileName(attachment: AttachmentMetadata, mimeType: string): string {
  const existing = attachment.fileName?.trim();
  const sameType = mimeType.toLowerCase() === attachment.mimeType.toLowerCase();
  if (existing && sameType) {
    return existing;
  }
  const ext = DEFAULT_UPLOAD_EXTENSION_BY_MIME[mimeType.toLowerCase()] ?? ".img";
  const stem = existing ? existing.replace(/\.[^./\\]*$/, "") : "";
  return `${stem || attachment.id}${ext}`;
}

function decodeBase64(data: string): Uint8Array {
  const decoded = atob(data);
  const bytes = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index++) bytes[index] = decoded.charCodeAt(index);
  return bytes;
}

export interface ImageUploadClient {
  uploadFile: (input: { fileName: string; mimeType: string; bytes: Uint8Array }) => Promise<{
    requestId: string;
    file: UploadedFileAttachment | null;
    error: string | null;
  }>;
}

export interface ImageSendClient extends ImageUploadClient {
  getLastServerInfoMessage: () => { features?: { uploadedImageAttachments?: boolean } } | null;
}

export interface PreparedImagePayload {
  images?: Array<{ data: string; mimeType: string }>;
  attachments?: UploadedFileAttachment[];
}

export async function findExistingAttachment(
  input: FindAttachmentInput,
): Promise<AttachmentMetadata | null> {
  const store = await getAttachmentStore();
  if (!store.find) {
    return null;
  }
  return await store.find(input);
}

export async function readAttachmentBytes(attachment: AttachmentMetadata): Promise<Uint8Array> {
  const store = await getAttachmentStore();
  return await store.readBytes({ attachment });
}

/**
 * Uploads persisted image attachments sequentially via `file.upload.request` so multi-photo
 * batches drain cleanly between files instead of queueing concurrently on mobile sockets.
 * Each uploaded image is marked with `role: "image"` inside `uploaded_file` so capable daemons
 * resolve it into a native vision block.
 *
 * Every image is prepared exactly like an inline send first: source metadata (location, camera)
 * is removed and the size limits apply. The stored original is never uploaded.
 */
export async function uploadImageAttachments(input: {
  client: ImageUploadClient;
  images: readonly AttachmentMetadata[] | undefined;
}): Promise<UploadedFileAttachment[] | undefined> {
  if (!input.images || input.images.length === 0) {
    return undefined;
  }

  return await withRetainedAttachments(input.images, async () => {
    const prepared = (await encodeAttachmentsForSend(input.images)) ?? [];
    const uploaded: UploadedFileAttachment[] = [];
    for (const [index, image] of prepared.entries()) {
      const response = await input.client.uploadFile({
        fileName: resolveUploadedImageFileName(input.images![index]!, image.mimeType),
        mimeType: image.mimeType,
        bytes: decodeBase64(image.data),
      });
      if (response.error || !response.file) {
        throw new Error(response.error ?? "Upload failed.");
      }
      uploaded.push({
        ...response.file,
        role: "image",
      });
    }

    return uploaded;
  });
}

/**
 * Prepares image attachments for agent prompt/create RPCs.
 *
 * Hosts advertising `server_info.features.uploadedImageAttachments` receive sequential
 * `file.upload.request` uploads tagged with `role: "image"`. Older hosts strip `role: "image"`
 * and degrade the upload to plain file-path text, so they keep receiving inline base64 `images`.
 */
export async function prepareImageAttachmentsForSend(input: {
  client: ImageSendClient;
  images: readonly AttachmentMetadata[] | undefined;
}): Promise<PreparedImagePayload> {
  if (!input.images || input.images.length === 0) {
    return {};
  }

  // COMPAT(uploadedImageAttachments): added in v0.18.2, remove gate after 2027-06-01.
  if (input.client.getLastServerInfoMessage()?.features?.uploadedImageAttachments === true) {
    const attachments = await uploadImageAttachments({
      client: input.client,
      images: input.images,
    });
    return attachments ? { attachments } : {};
  }

  const images = await encodeAttachmentsForSend(input.images);
  return images ? { images } : {};
}

export async function resolveAttachmentPreviewUrl(attachment: AttachmentMetadata): Promise<string> {
  const store = await getAttachmentStore();
  return await store.resolvePreviewUrl({ attachment });
}

export async function releaseAttachmentPreviewUrl(input: {
  attachment: AttachmentMetadata;
  url: string;
}): Promise<void> {
  const store = await getAttachmentStore();
  if (!store.releasePreviewUrl) {
    return;
  }
  await store.releasePreviewUrl({ attachment: input.attachment, url: input.url });
}

export async function deleteAttachments(
  attachments: readonly AttachmentMetadata[] | undefined,
): Promise<void> {
  if (!attachments || attachments.length === 0) {
    return;
  }
  const store = await getAttachmentStore();
  await Promise.all(
    attachments.map(async (attachment) => {
      try {
        await store.delete({ attachment });
      } catch (error) {
        console.warn("[attachments] Failed to delete attachment", {
          id: attachment.id,
          error,
        });
      }
    }),
  );
}

export async function garbageCollectAttachments(input: {
  referencedIds: ReadonlySet<string>;
}): Promise<void> {
  pendingGarbageCollections += 1;
  if (!persistenceBarrier) {
    persistenceBarrier = new Promise<void>((resolve) => {
      releasePersistenceBarrier = resolve;
    });
  }

  const previousGarbageCollection = garbageCollectionTail;
  const currentGarbageCollection = (async () => {
    await previousGarbageCollection;
    while (activePersistence.size > 0) {
      await Promise.allSettled(activePersistence);
    }
    const referencedIds = new Set(input.referencedIds);
    for (const id of collectRetainedAttachmentIds()) {
      referencedIds.add(id);
    }
    for (const id of await collectSourcedAttachmentIds()) {
      referencedIds.add(id);
    }
    for (const id of persistedDuringGarbageCollection) {
      referencedIds.add(id);
    }
    for (const id of await collectPinnedUploadAttachmentIds()) {
      referencedIds.add(id);
    }
    for (const id of await defaultWorkspaceFileCache.collectCachedAttachmentIds()) {
      referencedIds.add(id);
    }
    const store = await getAttachmentStore();
    await store.garbageCollect({ referencedIds });
  })();
  garbageCollectionTail = currentGarbageCollection.catch(() => undefined);

  try {
    await currentGarbageCollection;
  } finally {
    pendingGarbageCollections -= 1;
    if (pendingGarbageCollections === 0) {
      persistedDuringGarbageCollection.clear();
      const release = releasePersistenceBarrier;
      releasePersistenceBarrier = null;
      persistenceBarrier = null;
      release?.();
    }
  }
}
