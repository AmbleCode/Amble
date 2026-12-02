import { parseDocument } from "yaml";
import { posix } from "node:path";
import {
  readBoundedExplorerFileSync,
  listExplorerMetadataEntriesSync,
  isExplorerMetadataFileSync,
  type ExplorerMetadataInventory,
} from "../../../server/file-explorer/service.js";

export const MAX_SCRIPT_METADATA_BYTES = 128 * 1024;
export const MAX_DISCOVERY_METADATA_BYTES = 4 * 1024 * 1024;
export interface ScriptMetadataReader {
  read(path: string): string | null;
  exists(path: string): boolean;
  directories(path: string): string[];
}

export function projectScriptMetadata(root: string): ScriptMetadataReader {
  const reads = new Map<string, string | null>();
  const inventories = new Map<string, ExplorerMetadataInventory | null>();
  const comparable = (name: string) => (process.platform === "win32" ? name.toLowerCase() : name);
  const normalized = (name: string) =>
    process.platform === "win32" ? name.replaceAll("\\", "/") : name;
  let bytesRead = 0;

  function parentProvesAbsent(directory: string): boolean {
    const relative = posix.normalize(normalized(directory));
    // Only skip work for safe relative descendants. Actual reads retain gateway checks.
    if (
      relative === "." ||
      relative === "./" ||
      relative === "" ||
      posix.isAbsolute(relative) ||
      relative.includes(":") ||
      relative.split("/").length > 8 ||
      relative.split("/").includes("..")
    )
      return false;
    const parent = inventory(posix.dirname(relative));
    if (!parent?.complete) return false;
    const name = comparable(posix.basename(relative));
    // Links are listed as files; they must still reach the scoped gateway.
    return (
      !parent.directories.some((entry) => comparable(entry) === name) &&
      !parent.files.some((entry) => comparable(entry) === name)
    );
  }

  function inventory(directory: string): ExplorerMetadataInventory | null {
    const key = comparable(normalized(directory));
    if (!inventories.has(key)) {
      let entries: ExplorerMetadataInventory | null = null;
      try {
        entries = parentProvesAbsent(directory)
          ? { files: [], directories: [], complete: true }
          : listExplorerMetadataEntriesSync({ root, relativePath: directory });
      } catch {
        // An unavailable listing cannot prove a file absent; keep protected reads.
      }
      inventories.set(key, entries);
    }
    return inventories.get(key)!;
  }

  function mayHaveFile(relativePath: string): boolean {
    const file = normalized(relativePath);
    const entries = inventory(posix.dirname(file));
    if (!entries) return true;
    // An inventory stopped at its limit cannot prove an unlisted file absent.
    return (
      !entries.complete ||
      entries.files.some((name) => comparable(name) === comparable(posix.basename(file)))
    );
  }

  return {
    read(relativePath) {
      if (reads.has(relativePath)) return reads.get(relativePath)!;
      let result: string | null = null;
      try {
        if (bytesRead >= MAX_DISCOVERY_METADATA_BYTES) return null;
        if (!mayHaveFile(relativePath)) {
          reads.set(relativePath, null);
          return null;
        }
        const bytes = readBoundedExplorerFileSync(
          { root, relativePath },
          Math.min(MAX_SCRIPT_METADATA_BYTES, MAX_DISCOVERY_METADATA_BYTES - bytesRead),
        );
        bytesRead += bytes.byteLength;
        result = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        // Optional metadata is absent, invalid, oversized or outside the approved root.
      }
      reads.set(relativePath, result);
      return result;
    },
    exists(relativePath) {
      try {
        if (!mayHaveFile(relativePath)) return false;
        return isExplorerMetadataFileSync({ root, relativePath });
      } catch {
        return false;
      }
    },
    directories(relativePath) {
      return inventory(relativePath)?.directories ?? [];
    },
  };
}

export function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** JSONC comment removal preserves quoted strings; no project code is evaluated. */
function stripJsonComments(text: string): string {
  let output = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      output += char;
      if (char === "\\") output += text[++i] ?? "";
      else if (char === '"') quoted = false;
    } else if (char === '"') {
      quoted = true;
      output += char;
    } else if (char === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      output += "\n";
    } else if (char === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      if (end < 0) throw new Error("invalid JSONC comment");
      i = end + 1;
      output += " ";
    } else output += char;
  }
  // A second string-aware pass removes trailing commas only outside strings.
  return output.replace(/("(?:[^"\\]|\\.)*")|,\s*(?=[}\]])/g, (_match, string) => string ?? "");
}

export function json(text: string | null, comments = false): Record<string, unknown> {
  if (!text) return {};
  try {
    return object(JSON.parse(comments ? stripJsonComments(text) : text));
  } catch {
    return {};
  }
}

export function yaml(text: string | null): Record<string, unknown> {
  if (!text) return {};
  try {
    const document = parseDocument(text, { uniqueKeys: true });
    if (document.errors.length) return {};
    return object(document.toJS({ maxAliasCount: 20 }));
  } catch {
    return {};
  }
}
