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
  if (source.kind === "uri") URL.revokeObjectURL(source.uri);
}

function decodePreviewText(bytes: Uint8Array): UploadPreviewSource {
  const text = new TextDecoder().decode(bytes);
  return {
    kind: "text",
    text: text.length > TEXT_PREVIEW_MAX_CHARS ? text.slice(0, TEXT_PREVIEW_MAX_CHARS) : text,
  };
}

/** Fetches the upload into an object URL (or decoded text) for the web viewer. */
export async function loadUploadPreviewSource(
  request: UploadPreviewSourceRequest,
): Promise<UploadPreviewSource> {
  const response = await fetch(
    request.url,
    request.authHeader ? { headers: { Authorization: request.authHeader } } : undefined,
  );
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  if (uploadPreviewIsTextual(classifyUploadPreview(request.mimeType, request.fileName))) {
    const text = await response.text();
    return {
      kind: "text",
      text: text.length > TEXT_PREVIEW_MAX_CHARS ? text.slice(0, TEXT_PREVIEW_MAX_CHARS) : text,
    };
  }
  const blob = await response.blob();
  return { kind: "uri", uri: URL.createObjectURL(blob) };
}

/** Creates an object URL from bytes already read over the session connection. */
export async function saveUploadPreviewBytes(
  request: UploadPreviewBytesRequest,
): Promise<UploadPreviewSource> {
  if (uploadPreviewIsTextual(classifyUploadPreview(request.mimeType, request.fileName))) {
    return decodePreviewText(request.bytes);
  }
  const blob = new Blob([new Uint8Array(request.bytes)], {
    type: request.mimeType || "application/octet-stream",
  });
  return { kind: "uri", uri: URL.createObjectURL(blob) };
}
