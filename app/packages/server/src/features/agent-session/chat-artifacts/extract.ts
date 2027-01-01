import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import type MarkdownIt from "markdown-it";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";

/** What one stored timeline item says the chat made or shared. */
export type ArtifactMention =
  | {
      type: "file";
      /** As written by the agent: relative, absolute, `~` or `file:`. */
      reference: string;
      /** A link only lists a document; a completed write lists any file. */
      requireDeliverable: boolean;
      /** An edit never lists a file, it only brings an existing record's copy up to date. */
      refreshOnly: boolean;
    }
  | {
      type: "upload";
      id: string;
      label: string;
      mimeType: string;
      size: number;
      path: string;
    }
  | { type: "image"; data: string; mimeType: string };

// These mirror the app's collector (agent-artifacts/generated.ts and attachments/file-types.ts),
// which older hosts still rely on.
const MEDIA_MIME_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".heic": "image/heic",
  ".heif": "image/heif",
  ".avif": "image/avif",
  ".tif": "image/tiff",
  ".tiff": "image/tiff",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".flac": "audio/flac",
  ".ogg": "audio/ogg",
  ".aac": "audio/aac",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".ogv": "video/ogg",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
};

const DOCUMENT_EXTENSIONS = new Set(
  (
    "pdf doc docx odt rtf ppt pptx odp xls xlsx xlsm ods csv tsv zip tar gz 7z rar tgz xlsb " +
    "epub md markdown mdx txt pages numbers key keynote"
  )
    .split(" ")
    .map((extension) => `.${extension}`),
);

export function describeFile(filePath: string): { mimeType: string; deliverable: boolean } {
  const extension = path.extname(filePath).toLowerCase();
  const mimeType = MEDIA_MIME_TYPES[extension] ?? "application/octet-stream";
  return {
    mimeType,
    deliverable: mimeType !== "application/octet-stream" || DOCUMENT_EXTENSIONS.has(extension),
  };
}

const require = createRequire(import.meta.url);
let parser: MarkdownIt | undefined;

/** markdown-it loads with the first message to scan, not with the daemon. */
function loadParser(): MarkdownIt {
  if (!parser) {
    const Parser = require("markdown-it") as typeof MarkdownIt;
    const created = new Parser({ linkify: true });
    const defaultValidateLink = created.validateLink.bind(created);
    created.validateLink = (url: string) =>
      url.trim().toLowerCase().startsWith("file://") || defaultValidateLink(url);
    parser = created;
  }
  return parser;
}

type Token = ReturnType<MarkdownIt["parse"]>[number];

function linkedReferences(tokens: readonly Token[]): { value: string; encoded: boolean }[] {
  const found: { value: string; encoded: boolean }[] = [];
  for (const token of tokens) {
    if (token.type === "image" || token.type === "link_open") {
      const value = token.attrGet(token.type === "image" ? "src" : "href");
      if (value) found.push({ value, encoded: true });
    }
    if (token.type === "code_inline") found.push({ value: token.content, encoded: false });
    if (token.children) found.push(...linkedReferences(token.children));
  }
  return found;
}

/** The local path a link or tool argument names, or null for web links and unusable text. */
export function localReference(value: string, encoded: boolean): string | null {
  let reference = value.trim();
  let decode = encoded;
  if (/^file:\/\//i.test(reference)) {
    try {
      const url = new URL(reference);
      if (url.hostname && url.hostname !== "localhost") return null;
      reference = url.pathname.replace(/^\/([A-Za-z]:\/)/, "$1");
      decode = true;
    } catch {
      return null;
    }
  } else {
    const windowsPath =
      /^[A-Za-z]:[\\/]/.test(reference) || (encoded && /^[A-Za-z]:(?:%5c|%2f)/i.test(reference));
    if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(reference) && !windowsPath) return null;
    if (reference.startsWith("//")) return null;
    if (encoded) reference = reference.split(/[?#]/, 1)[0] ?? "";
  }
  if (decode) {
    try {
      reference = decodeURIComponent(reference);
    } catch {
      return null;
    }
  }
  // Looking at a network share would make the host sign in to whatever a reply names.
  const unusable =
    !reference ||
    /^\/?[\\/]{2}/.test(reference) ||
    reference.length > 4096 ||
    [...reference].some((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127;
    });
  return unusable ? null : reference;
}

/** Absolute candidates for a reference, the literal one first, then without a `:line` suffix. */
export function resolveCandidates(reference: string, cwd: string): string[] {
  let value = reference;
  if (process.platform === "win32" && /^\/[A-Za-z]:[\\/]/.test(value)) value = value.slice(1);
  if (value.startsWith("file:")) value = fileURLToPath(value);
  if (value === "~" || value.startsWith("~/") || value.startsWith("~\\")) {
    value = path.join(os.homedir(), value.slice(1));
  }
  const bare = value.replace(/:\d+(?::\d+)?$/, "");
  return [...new Set([value, bare])].map((candidate) => path.resolve(cwd, candidate));
}

function createdByEdit(unifiedDiff: string | undefined): boolean {
  // Providers that create files through a patch report an edit against /dev/null.
  return unifiedDiff !== undefined && /^--- \/dev\/null\r?$/m.test(unifiedDiff);
}

function fileMention(
  value: string,
  encoded: boolean,
  flags: { requireDeliverable?: boolean; refreshOnly?: boolean } = {},
): ArtifactMention[] {
  const reference = localReference(value, encoded);
  if (!reference) return [];
  return [
    {
      type: "file",
      reference,
      requireDeliverable: flags.requireDeliverable ?? false,
      refreshOnly: flags.refreshOnly ?? false,
    },
  ];
}

export function extractMentions(item: AgentTimelineItem): ArtifactMention[] {
  if (item.type === "assistant_message") {
    return linkedReferences(loadParser().parse(item.text, {})).flatMap(({ value, encoded }) =>
      fileMention(value, encoded, { requireDeliverable: true }),
    );
  }
  if (item.type === "tool_call") {
    if (item.status !== "completed") return [];
    if (item.detail.type === "write") return fileMention(item.detail.filePath, false);
    if (item.detail.type === "edit") {
      return fileMention(item.detail.filePath, false, {
        refreshOnly: !createdByEdit(item.detail.unifiedDiff),
      });
    }
    return [];
  }
  if (item.type !== "user_message") return [];
  const shared: ArtifactMention[] = (item.images ?? []).map((image) => ({
    type: "image",
    data: image.data,
    mimeType: image.mimeType,
  }));
  for (const attachment of item.attachments ?? []) {
    if (attachment.type !== "uploaded_file") continue;
    shared.push({
      type: "upload",
      id: attachment.id,
      label: attachment.fileName,
      mimeType: attachment.mimeType,
      size: attachment.size,
      path: attachment.path,
    });
  }
  return shared;
}
