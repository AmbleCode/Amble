import type { WorkspaceFileLocation } from "@/workspace/file-open";
import { isVscodiumIdeInstalled } from "./vscodium-availability";

/**
 * Formats Amble already renders with a dedicated preview. Everything else opens
 * in the IDE page, including source, config, lockfiles and extensionless files.
 */
const PREVIEW_EXTENSIONS = new Set([
  // Rendered text
  "md",
  "markdown",
  "html",
  "htm",
  // Documents and spreadsheets
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "csv",
  "tsv",
  "ppt",
  "pptx",
  "odt",
  "ods",
  "odp",
  "epub",
  "rtf",
  // Images
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "svg",
  "bmp",
  "ico",
  "avif",
  "heic",
  "tif",
  "tiff",
  // Video and audio
  "mp4",
  "mov",
  "webm",
  "m4v",
  "mkv",
  "avi",
  "mp3",
  "wav",
  "ogg",
  "m4a",
  "flac",
  "aac",
  "opus",
  // Archives, fonts and binaries
  "zip",
  "tar",
  "gz",
  "tgz",
  "7z",
  "rar",
  "dmg",
  "iso",
  "ttf",
  "otf",
  "woff",
  "woff2",
  "exe",
  "dll",
  "so",
  "dylib",
  "node",
  "wasm",
  "class",
  "jar",
  "bin",
]);

export function isIdeEditablePath(path: string): boolean {
  const name = path.split(/[\\/]/u).findLast(Boolean) ?? path;
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  return !PREVIEW_EXTENSIONS.has(extension);
}

/** Only local workspace files route to the page; artifacts keep their readers. */
export function shouldOpenWorkspaceFileInIde(
  location: Pick<WorkspaceFileLocation, "path" | "artifact">,
  options: { isLocalWorkspace?: boolean } = {},
): boolean {
  // The embedded engine only sees this computer's folders.
  if (options.isLocalWorkspace === false) return false;
  if (!isVscodiumIdeInstalled()) return false;
  if (location.artifact) return false;
  return isIdeEditablePath(location.path);
}
