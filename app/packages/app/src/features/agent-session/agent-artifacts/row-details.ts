import { formatMessageTimestamp } from "@/utils/time";
import type { AgentArtifactItem } from "./projection";
import { formatByteSize } from "./upload-preview";

const EXTENSION = /^[A-Za-z0-9]{1,8}$/;

/**
 * Splits a file name so a row can shorten the stem and still show the extension. A leading
 * dot (`.gitignore`) is the name itself, not an extension.
 */
export function splitArtifactName(name: string): { stem: string; extension: string } {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || !EXTENSION.test(name.slice(dot + 1))) return { stem: name, extension: "" };
  return { stem: name.slice(0, dot), extension: name.slice(dot) };
}

function screenshotMimeType(item: Extract<AgentArtifactItem, { kind: "screenshot" }>) {
  return item.metadata?.mimeType ?? /^data:([^;,]+)/.exec(item.dataUri ?? "")?.[1];
}

/** A format name that needs no translation, or null when nothing says what the file is. */
function typeLabel(item: AgentArtifactItem): string | null {
  let extension = splitArtifactName(item.label).extension.slice(1).toLowerCase();
  if (!extension) {
    const mimeType = item.kind === "screenshot" ? screenshotMimeType(item) : item.mimeType;
    extension = /^(?:image|audio|video)\/([a-z0-9]{1,8})$/.exec(mimeType ?? "")?.[1] ?? "";
  }
  if (extension === "md" || extension === "markdown") return "Markdown";
  return extension ? extension.toUpperCase() : null;
}

/** Type, size and time, from what the conversation already carries. Unknown parts are left out. */
export function artifactDetails(item: AgentArtifactItem, now: Date = new Date()): string {
  const byteSize = item.kind === "screenshot" ? item.metadata?.byteSize : item.byteSize;
  const unavailable = item.kind !== "screenshot" && item.unavailable === true;
  return [
    unavailable ? "No longer available" : null,
    typeLabel(item),
    formatByteSize(byteSize ?? undefined),
    item.capturedAt ? formatMessageTimestamp(new Date(item.capturedAt), now) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
