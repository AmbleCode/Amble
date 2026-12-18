import { RASTER_IMAGE_FILE_EXTENSIONS, getFileExtension } from "@/attachments/file-types";
import { isPdfFilePath, PDF_MAX_BYTES } from "@/file-pane/pdf-preview/formats/index";
import { isWeb } from "@/constants/platform";
import {
  fileReaderKind,
  FILE_READER_MAX_BYTES,
} from "@/features/file-previews/file-readers/formats/index";
import {
  isSpreadsheetFilePath,
  SPREADSHEET_MAX_BYTES,
} from "@/features/file-previews/spreadsheet-preview/formats/index";

/** How the upload viewer can present a shared file. */
export type UploadPreviewKind =
  | "image"
  | "audio"
  | "video"
  | "markdown"
  | "text"
  | "document"
  | "spreadsheet"
  | "pdf"
  | "binary";

// Hosts and pickers hand many images a generic mime type. The extension is the only
// remaining hint, and a wrong "image" guess is cheaper than a tile that never previews.
const IMAGE_FILE_EXTENSIONS = new Set([...RASTER_IMAGE_FILE_EXTENSIONS, "svg", "ico"]);

const AUDIO_FILE_EXTENSIONS = new Set(["aac", "flac", "m4a", "mp3", "oga", "ogg", "opus", "wav"]);

const VIDEO_FILE_EXTENSIONS = new Set(["m4v", "mov", "mp4", "ogv", "webm"]);

// Markdown renders through the app's own renderer rather than as monospace source, so a
// document the agent wrote reads the way the person wrote it.
const MARKDOWN_FILE_EXTENSIONS = new Set(["md", "markdown", "mdx"]);

const TEXT_MIME_TYPES = new Set([
  "application/json",
  "application/xml",
  "application/yaml",
  "application/x-yaml",
  "application/toml",
  "application/sql",
  "application/graphql",
  "application/javascript",
  "application/x-sh",
]);

const SPREADSHEET_MIME_TYPES = new Set([
  "text/csv",
  "text/tab-separated-values",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.oasis.opendocument.spreadsheet",
  "application/vnd.ms-excel.sheet.macroenabled.12",
  "application/vnd.ms-excel.sheet.binary.macroenabled.12",
  "application/vnd.apple.numbers",
]);

function isSpreadsheetPreview(mimeType: string, fileName: string): boolean {
  return isSpreadsheetFilePath(fileName) || SPREADSHEET_MIME_TYPES.has(mimeType);
}

const TEXT_FILE_EXTENSIONS = new Set([
  "txt",
  "log",
  "csv",
  "tsv",
  "json",
  "jsonc",
  "yaml",
  "yml",
  "toml",
  "xml",
  "html",
  "css",
  "scss",
  "js",
  "mjs",
  "cjs",
  "jsx",
  "ts",
  "tsx",
  "py",
  "rb",
  "go",
  "rs",
  "java",
  "kt",
  "swift",
  "c",
  "h",
  "cpp",
  "hpp",
  "cs",
  "sh",
  "ps1",
  "sql",
  "graphql",
  "gql",
  "env",
  "ini",
  "conf",
]);

/** Classifies a shared upload by its declared mime type, falling back to the file name. */
export function classifyUploadPreview(mimeType: string, fileName: string): UploadPreviewKind {
  const normalized = mimeType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  if (normalized.startsWith("image/")) return "image";
  if (normalized.startsWith("audio/")) return "audio";
  if (normalized.startsWith("video/")) return "video";
  if (normalized === "application/pdf" || isPdfFilePath(fileName)) return "pdf";
  if (isSpreadsheetPreview(normalized, fileName)) return "spreadsheet";
  if (fileReaderKind(fileName, normalized)) return "document";
  if (normalized === "text/markdown" || normalized === "text/x-markdown") return "markdown";
  if (normalized.startsWith("text/") || TEXT_MIME_TYPES.has(normalized)) return "text";
  const extension = getFileExtension(fileName).slice(1);
  if (!extension) return "binary";
  if (IMAGE_FILE_EXTENSIONS.has(extension)) return "image";
  if (AUDIO_FILE_EXTENSIONS.has(extension)) return "audio";
  if (VIDEO_FILE_EXTENSIONS.has(extension)) return "video";
  if (MARKDOWN_FILE_EXTENSIONS.has(extension)) return "markdown";
  return TEXT_FILE_EXTENSIONS.has(extension) ? "text" : "binary";
}

/** True when the preview body is decoded characters rather than bytes to a media surface. */
export function uploadPreviewIsTextual(kind: UploadPreviewKind): boolean {
  return kind === "markdown" || kind === "text";
}

/** Unknown binary formats retain their external-app fallback. */
export function uploadPreviewNeedsExternalApp(kind: UploadPreviewKind): boolean {
  return kind === "binary";
}

/**
 * True when the viewer needs bytes. Unknown binaries stay metadata-only.
 */
export function uploadPreviewNeedsBytes(
  kind: UploadPreviewKind,
  options: { canPlayVideo: boolean },
): boolean {
  if (kind === "binary") return false;
  if (kind === "video") return options.canPlayVideo;
  return true;
}

// Bounded previews use the session read RPC on local, paired LAN/overlay and relay
// connections. Images, text and audio get a bound; video does not.
const IMAGE_RPC_PREVIEW_MAX_BYTES = 20 * 1024 * 1024;
const TEXT_RPC_PREVIEW_MAX_BYTES = 2 * 1024 * 1024;
// Audio clips are small enough to read once and play from a local blob/cache file.
// Keeping this bounded lets recordings play over relay without opening a stream.
const AUDIO_RPC_PREVIEW_MAX_BYTES = 32 * 1024 * 1024;

/**
 * Byte limit for a session preview, or null when the kind needs HTTP streaming.
 * Reading is single-shot, so large media is not fetched this way.
 */
export function uploadPreviewRpcMaxBytes(kind: UploadPreviewKind): number | null {
  if (kind === "pdf") return PDF_MAX_BYTES[isWeb ? "web" : "native"];
  if (kind === "spreadsheet") return SPREADSHEET_MAX_BYTES;
  if (kind === "document") return FILE_READER_MAX_BYTES;
  if (kind === "image") return IMAGE_RPC_PREVIEW_MAX_BYTES;
  if (kind === "audio") return AUDIO_RPC_PREVIEW_MAX_BYTES;
  if (uploadPreviewIsTextual(kind)) return TEXT_RPC_PREVIEW_MAX_BYTES;
  return null;
}

/** True when a failed preview or token request means the artifact was removed or is gone. */
export function isArtifactUnavailableError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return /upload not found|file not found|no file found|no such file|\bENOENT\b|no longer (?:available|exists)|file could not be found/i.test(
    message,
  );
}

export function formatByteSize(byteSize: number | undefined): string | null {
  if (!byteSize || byteSize <= 0) return null;
  if (byteSize < 1024) return `${byteSize} B`;
  if (byteSize < 1024 * 1024) return `${(byteSize / 1024).toFixed(1)} KB`;
  return `${(byteSize / (1024 * 1024)).toFixed(1)} MB`;
}
