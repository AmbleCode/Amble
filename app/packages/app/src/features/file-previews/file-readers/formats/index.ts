import { getFileExtension } from "@/attachments/file-types";

export type FileReaderKind = "office" | "apple" | "ebook" | "archive";

// Readers hold only the selected document. Expanded/container limits belong to
// each decoder; this bound also applies before bytes cross the session connection.
export const FILE_READER_MAX_BYTES = 16 * 1024 * 1024;

const extensions: Record<string, FileReaderKind> = {
  ".doc": "office",
  ".docx": "office",
  ".odt": "office",
  ".rtf": "office",
  ".ppt": "office",
  ".pptx": "office",
  ".odp": "office",
  ".pages": "apple",
  ".key": "apple",
  ".keynote": "apple",
  ".epub": "ebook",
  ".zip": "archive",
  ".7z": "archive",
  ".tar": "archive",
  ".gz": "archive",
  ".tgz": "archive",
  ".rar": "archive",
};

const mimeExtensions: Record<string, string> = {
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/vnd.oasis.opendocument.text": ".odt",
  "application/rtf": ".rtf",
  "text/rtf": ".rtf",
  "application/vnd.ms-powerpoint": ".ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
  "application/vnd.oasis.opendocument.presentation": ".odp",
  "application/vnd.apple.pages": ".pages",
  "application/vnd.apple.keynote": ".key",
  "application/epub+zip": ".epub",
  "application/zip": ".zip",
  "application/x-zip-compressed": ".zip",
  "application/x-7z-compressed": ".7z",
  "application/x-tar": ".tar",
  "application/gzip": ".gz",
  "application/x-gzip": ".gz",
  "application/vnd.rar": ".rar",
  "application/x-rar-compressed": ".rar",
};

function mimeExtension(mimeType: string): string | undefined {
  return mimeExtensions[mimeType.split(";", 1)[0]?.trim().toLowerCase() ?? ""];
}

export function fileReaderKind(path: string, mimeType = ""): FileReaderKind | null {
  return extensions[getFileExtension(path)] ?? extensions[mimeExtension(mimeType) ?? ""] ?? null;
}

/** Supply a decoder format hint for uploads whose picker lost the extension. */
export function fileReaderName(path: string, mimeType = ""): string {
  if (extensions[getFileExtension(path)]) return path;
  const extension = mimeExtension(mimeType);
  return extension ? `${path}${extension}` : path;
}

export function isFileReaderPath(path: string): boolean {
  return fileReaderKind(path) !== null;
}
