// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { getFileExtension, getMimeTypeFromPath } from "@/attachments/file-types";
import {
  copyDesktopAttachmentFile,
  deleteDesktopAttachmentFile,
  readDesktopAttachmentChunk,
} from "@/desktop/attachments/desktop-file-commands";
import type { FileUploadSource } from "@getpaseo/client";
import { MAX_FILE_UPLOAD_BYTES } from "@getpaseo/protocol/file-upload";
import { persistAttachmentFromFileUri } from "./service";
import { retainAttachmentForGarbageCollection } from "./gc-retention";
import { readDesktopFileBase64 } from "@/desktop/attachments/desktop-preview-url";

export interface SelectedFile {
  fileName: string;
  mimeType: string;
  byteSize?: number;
  readBytes(maxBytes?: number): Promise<Uint8Array>;
  open?(): Promise<FileUploadSource>;
}

export function selectedBlob(file: Blob, fileName: string, mimeType: string): SelectedFile {
  return {
    fileName,
    mimeType,
    byteSize: file.size,
    readBytes: async (maxBytes) => {
      assertSelectedFileSize(file.size, maxBytes);
      return new Uint8Array(await file.arrayBuffer());
    },
    open: async () => ({
      size: file.size,
      read: async (offset, length) =>
        new Uint8Array(await file.slice(offset, offset + length).arrayBuffer()),
    }),
  };
}

export function selectedDesktopFile(
  path: string,
  fileName: string,
  mimeType: string,
): SelectedFile {
  return {
    fileName,
    mimeType,
    readBytes: (maxBytes) => readDesktopFileBytes(path, maxBytes),
    open: async () => {
      const id = crypto.randomUUID();
      const release = retainAttachmentForGarbageCollection(id);
      try {
        // The persistence owner serializes this copy against cache collection.
        const managed = await persistAttachmentFromFileUri({
          id,
          uri: path,
          fileName,
          mimeType,
          maxBytes: MAX_FILE_UPLOAD_BYTES,
        });
        return {
          size: managed.byteSize ?? 0,
          read: (offset: number, length: number) =>
            readDesktopAttachmentChunk({ path: managed.storageKey, offset, length }),
          dispose: async () => {
            try {
              await deleteDesktopAttachmentFile({ path: managed.storageKey });
            } finally {
              release();
            }
          },
        };
      } catch (error) {
        release();
        throw error;
      }
    },
  };
}

export class SelectedFileTooLargeError extends Error {
  constructor() {
    super("The selected file exceeds the allowed size.");
    this.name = "SelectedFileTooLargeError";
  }
}

export function assertSelectedFileSize(byteSize: number, maxBytes?: number): void {
  if (maxBytes !== undefined && byteSize > maxBytes) throw new SelectedFileTooLargeError();
}

export function selectedFileFromWebFile(file: File): SelectedFile {
  return {
    fileName: file.name,
    mimeType: file.type || getMimeTypeFromPath(file.name),
    readBytes: async () => new Uint8Array(await file.arrayBuffer()),
  };
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export async function readDesktopFileBytes(path: string, maxBytes?: number): Promise<Uint8Array> {
  const { path: managedPath, byteSize } = await copyDesktopAttachmentFile({
    attachmentId: crypto.randomUUID(),
    sourcePath: path,
    extension: getFileExtension(path) || null,
  });
  try {
    assertSelectedFileSize(byteSize, maxBytes);
    const base64 = await readDesktopFileBase64(managedPath);
    const bytes = base64ToUint8Array(base64);
    assertSelectedFileSize(bytes.byteLength, maxBytes);
    return bytes;
  } finally {
    // Bounded local intake is transient; ordinary attachment callers keep their storage lifecycle.
    if (maxBytes !== undefined) await deleteDesktopAttachmentFile({ path: managedPath });
  }
}
