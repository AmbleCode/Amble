import { getFileExtension, getMimeTypeFromPath } from "@/attachments/file-types";
import { createAssistantMarkdownParser } from "@/utils/assistant-markdown-parser";
import { resolveWorkspaceFilePaths } from "@/workspace/file-open";
import { resolveFilePreviewReadTarget } from "@/file-explorer/preview-target";
import type { StreamItem } from "@/types/stream";
import type { AgentArtifactGenerated } from "./projection";

// Auto-collect download-oriented deliverables. Text, markup and configuration formats
// also describe working project files, so editing or mentioning them is not enough.
const DOCUMENT_EXTENSIONS = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".odt",
  ".rtf",
  ".ppt",
  ".pptx",
  ".odp",
  ".xls",
  ".xlsx",
  ".xlsm",
  ".ods",
  ".csv",
  ".tsv",
  ".zip",
  ".tar",
  ".gz",
  ".7z",
  ".rar",
  ".tgz",
  ".xlsb",
  ".epub",
  // A document the agent writes is a result, not working material, so prose belongs
  // with the other deliverables. Without these, a tracker or spec the agent authored
  // never reached this list at all.
  ".md",
  ".markdown",
  ".mdx",
  ".txt",
  // Apple equivalents of the Office formats already listed above.
  ".pages",
  ".numbers",
  ".key",
  ".keynote",
]);
const MEDIA_MIME_TYPES: Record<string, string> = {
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
};
const parser = createAssistantMarkdownParser();
type Token = ReturnType<typeof parser.parse>[number];
const itemCache = new WeakMap<
  StreamItem,
  {
    workspaceRoot: string;
    artifacts: readonly AgentArtifactGenerated[];
  }
>();

function localPath(source: string, encoded: boolean): string | null {
  let path = source.trim();
  if (/^file:\/\//i.test(path)) {
    try {
      const url = new URL(path);
      if (url.hostname && url.hostname !== "localhost") return null;
      path = url.pathname.replace(/^\/([A-Za-z]:\/)/, "$1");
      encoded = true;
    } catch {
      return null;
    }
  } else {
    const hasScheme = /^[A-Za-z][A-Za-z0-9+.-]*:/.test(path);
    // Markdown encodes backslashes in image/link destinations. Recognize that
    // drive prefix before the scheme guard, then decode it below just once.
    const windowsPath =
      /^[A-Za-z]:[\\/]/.test(path) || (encoded && /^[A-Za-z]:(?:%5c|%2f)/i.test(path));
    if ((hasScheme && !windowsPath) || path.startsWith("//")) return null;
    if (encoded) path = path.split(/[?#]/, 1)[0];
  }
  if (encoded) {
    try {
      path = decodeURIComponent(path);
    } catch {
      return null;
    }
  }
  const hasControlCharacter = [...path].some(
    (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
  );
  return hasControlCharacter ? null : path;
}

function artifactFromPath(input: {
  source: string;
  encoded: boolean;
  workspaceRoot: string;
  timestamp: Date;
  /**
   * True when the reference is a link in a reply rather than a completed write. A link
   * is the agent curating a result, so it only promotes a deliverable; a write is the
   * agent stating it created the file, so every write earns an entry.
   */
  requireDeliverable: boolean;
}): AgentArtifactGenerated | null {
  const path = localPath(input.source, input.encoded);
  if (!path) return null;
  const resolved = resolveWorkspaceFilePaths({ path, workspaceRoot: input.workspaceRoot });
  if (!resolved) return null;
  // Provider-generated images can live in the host's private temp directory. Use the
  // same target as the chat image viewer; the host still authorizes the selected path.
  const target = resolveFilePreviewReadTarget({
    path: resolved.relativePath ?? resolved.absolutePath,
    workspaceRoot: input.workspaceRoot,
  });
  if (!target) return null;
  const extension = getFileExtension(target.path);
  const mimeType = MEDIA_MIME_TYPES[extension] ?? getMimeTypeFromPath(target.path);
  const deliverable = mimeType !== "application/octet-stream" || DOCUMENT_EXTENSIONS.has(extension);
  if (input.requireDeliverable && !deliverable) return null;
  return {
    id: `generated:${resolved.absolutePath}`,
    label: target.path.split("/").pop() ?? target.path,
    path: target.path,
    cwd: target.cwd,
    mimeType,
    tier: deliverable ? "deliverable" : "working",
    capturedAt: input.timestamp.getTime(),
  };
}

interface LinkedPath {
  source: string;
  encoded: boolean;
}

function linkedPaths(tokens: readonly Token[]): LinkedPath[] {
  const paths: LinkedPath[] = [];
  for (const token of tokens) {
    const attribute = token.type === "image" ? "src" : "href";
    if (token.type === "image" || token.type === "link_open") {
      const source = token.attrGet(attribute);
      if (source) paths.push({ source, encoded: true });
    }
    if (token.type === "code_inline") paths.push({ source: token.content, encoded: false });
    if (token.children) paths.push(...linkedPaths(token.children));
  }
  return paths;
}

/** Replies and completed writes can deliver files; routine edits alone do not. */
export function collectGeneratedArtifacts(
  item: StreamItem,
  workspaceRoot: string | undefined,
): readonly AgentArtifactGenerated[] {
  if (!workspaceRoot) return [];
  const cached = itemCache.get(item);
  if (cached?.workspaceRoot === workspaceRoot) return cached.artifacts;
  const artifacts: AgentArtifactGenerated[] = [];
  const add = (source: string, encoded: boolean, requireDeliverable: boolean) => {
    const artifact = artifactFromPath({
      source,
      encoded,
      workspaceRoot,
      timestamp: item.timestamp,
      requireDeliverable,
    });
    if (artifact) artifacts.push(artifact);
  };
  if (item.kind === "assistant_message") {
    for (const { source, encoded } of linkedPaths(parser.parse(item.text, {})))
      add(source, encoded, true);
  } else if (item.kind === "tool_call" && item.payload.source === "agent") {
    const { status, detail } = item.payload.data;
    if (status === "completed" && detail.type === "write") {
      add(detail.filePath, false, false);
    }
  }
  itemCache.set(item, { workspaceRoot, artifacts });
  return artifacts;
}
