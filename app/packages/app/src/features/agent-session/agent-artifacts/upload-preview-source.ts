import { Paths, File as FSFile } from "expo-file-system";
import * as LegacyFileSystem from "expo-file-system/legacy";
import { getFileExtension } from "@/attachments/file-types";
import { classifyUploadPreview, uploadPreviewIsTextual } from "./upload-preview";

export interface UploadPreviewSourceRequest {
  url: string;
  authHeader: string | null;
  mimeType: string;
  fileName: string;
}

export interface UploadPreviewBytesRequest {
  bytes: Uint8Array;
  mimeType: string;
  fileName: string;
}

export type UploadPreviewSource =
  | { kind: "uri"; uri: string }
  | { kind: "text"; text: string }
  | { kind: "spreadsheet"; bytes: Uint8Array }
  | { kind: "document"; bytes: Uint8Array }
  | { kind: "pdf"; bytes: Uint8Array };

const TEXT_PREVIEW_MAX_CHARS = 512 * 1024;

export function releaseUploadPreviewSource(source: UploadPreviewSource): void {
  if (source.kind === "uri") {
    const file = new FSFile(source.uri);
    if (file.exists) file.delete();
  }
}

function decodePreviewText(bytes: Uint8Array): UploadPreviewSource {
  const text = new TextDecoder().decode(bytes);
  return {
    kind: "text",
    text: text.length > TEXT_PREVIEW_MAX_CHARS ? text.slice(0, TEXT_PREVIEW_MAX_CHARS) : text,
  };
}

function previewCacheFile(fileName: string): FSFile {
  const directory = Paths.cache ?? Paths.document;
  if (!directory) {
    throw new Error("No cache directory available.");
  }
  const extension = getFileExtension(fileName);
  return new FSFile(
    directory,
    `paseo-upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${extension}`,
  );
}

/** Downloads the upload into the app cache; text previews return the decoded body. */
export async function loadUploadPreviewSource(
  request: UploadPreviewSourceRequest,
): Promise<UploadPreviewSource> {
  const target = previewCacheFile(request.fileName);
  const resumable = LegacyFileSystem.createDownloadResumable(
    request.url,
    target.uri,
    request.authHeader ? { headers: { Authorization: request.authHeader } } : undefined,
  );
  const result = await resumable.downloadAsync();
  if (!result) {
    throw new Error("Download failed.");
  }
  if (uploadPreviewIsTextual(classifyUploadPreview(request.mimeType, request.fileName))) {
    const text = await LegacyFileSystem.readAsStringAsync(result.uri);
    return {
      kind: "text",
      text: text.length > TEXT_PREVIEW_MAX_CHARS ? text.slice(0, TEXT_PREVIEW_MAX_CHARS) : text,
    };
  }
  return { kind: "uri", uri: result.uri };
}

/** Stores bytes already read over the session connection, with no HTTP round trip. */
export async function saveUploadPreviewBytes(
  request: UploadPreviewBytesRequest,
): Promise<UploadPreviewSource> {
  if (uploadPreviewIsTextual(classifyUploadPreview(request.mimeType, request.fileName))) {
    return decodePreviewText(request.bytes);
  }
  const target = previewCacheFile(request.fileName);
  target.write(request.bytes);
  return { kind: "uri", uri: target.uri };
}
