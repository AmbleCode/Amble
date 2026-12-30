import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { LanguageServiceResult } from "@getpaseo/protocol/language-services";
import { isInside } from "./discovery.js";

const MAX_COMPLETIONS = 100;
const MAX_LOCATIONS = 100;
const MAX_DIAGNOSTICS = 100;
const MAX_HOVER_CHARS = 4_000;
const MAX_PREVIEW_FILE_BYTES = 1024 * 1024;

const COMPLETION_KINDS = [
  "text",
  "method",
  "function",
  "function",
  "property",
  "variable",
  "class",
  "interface",
  "namespace",
  "property",
  "constant",
  "constant",
  "enum",
  "keyword",
  "text",
  "constant",
  "text",
  "text",
  "text",
  "constant",
  "constant",
  "class",
  "function",
  "keyword",
  "type",
];

interface LspPosition {
  line: number;
  character: number;
}
interface LspRange {
  start: LspPosition;
  end: LspPosition;
}

export function completions(
  response: unknown,
  cursor: LspPosition,
  typed: string,
): NonNullable<LanguageServiceResult["completions"]> {
  const items = (
    Array.isArray(response) ? response : ((response as { items?: unknown[] } | null)?.items ?? [])
  ) as Array<{
    label?: unknown;
    kind?: number;
    detail?: unknown;
    sortText?: string;
    filterText?: string;
    insertText?: string;
    textEdit?: { newText?: string; range?: LspRange; replace?: LspRange };
  }>;
  // Filter before capping, or the wanted name can fall outside the first hundred.
  const prefix = typed.toLowerCase();
  return items
    .filter((item) => typeof item?.label === "string")
    .filter((item) =>
      isSubsequence(prefix, (item.filterText ?? (item.label as string)).toLowerCase()),
    )
    .sort((a, b) => (a.sortText ?? String(a.label)).localeCompare(b.sortText ?? String(b.label)))
    .slice(0, MAX_COMPLETIONS)
    .map((item) => {
      const range = item.textEdit?.range ?? item.textEdit?.replace;
      const insertText = item.textEdit?.newText ?? item.insertText;
      const completion: NonNullable<LanguageServiceResult["completions"]>[number] = {
        label: (item.label as string).slice(0, 200),
      };
      if (item.kind) completion.kind = COMPLETION_KINDS[item.kind - 1] ?? "text";
      if (typeof item.detail === "string") completion.detail = item.detail.slice(0, 200);
      if (insertText && insertText !== item.label)
        completion.insertText = insertText.slice(0, 2_000);
      if (range && range.start.line === cursor.line) completion.start = range.start.character;
      return completion;
    });
}

function isSubsequence(needle: string, haystack: string): boolean {
  let at = 0;
  for (const character of needle) {
    at = haystack.indexOf(character, at) + 1;
    if (at === 0) return false;
  }
  return true;
}

export function hoverText(response: unknown): string | undefined {
  const contents = (response as { contents?: unknown } | null)?.contents;
  const parts = (Array.isArray(contents) ? contents : [contents]).map((part) =>
    typeof part === "string" ? part : ((part as { value?: unknown } | undefined)?.value ?? ""),
  );
  const text = parts
    .filter((part): part is string => typeof part === "string" && part.trim() !== "")
    .join("\n\n")
    // Code fences read as noise in a plain tooltip.
    .replace(/^```.*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text ? text.slice(0, MAX_HOVER_CHARS) : undefined;
}

/**
 * Locations inside the folder, as relative paths. Anything outside it is only counted: the editor
 * reaches project files, and a server may point anywhere on the computer.
 */
export async function locations(
  response: unknown,
  root: string,
): Promise<{ locations: NonNullable<LanguageServiceResult["locations"]>; outside: number }> {
  const raw = (Array.isArray(response) ? response : response ? [response] : []) as Array<{
    uri?: string;
    range?: LspRange;
    targetUri?: string;
    targetSelectionRange?: LspRange;
  }>;
  const found: NonNullable<LanguageServiceResult["locations"]> = [];
  const files = new Map<string, string[]>();
  let outside = 0;
  for (const entry of raw) {
    if (found.length >= MAX_LOCATIONS) break;
    const uri = entry.targetUri ?? entry.uri;
    const range = entry.targetSelectionRange ?? entry.range;
    if (!uri || !range) continue;
    let real: string;
    try {
      real = await realpath(fileURLToPath(uri));
    } catch {
      outside += 1;
      continue;
    }
    if (!isInside(root, real)) {
      outside += 1;
      continue;
    }
    let lines = files.get(real);
    if (!lines) {
      const size = (await stat(real)).size;
      lines = size > MAX_PREVIEW_FILE_BYTES ? [] : (await readFile(real, "utf8")).split(/\r?\n/);
      files.set(real, lines);
    }
    const preview = lines[range.start.line]?.trim().slice(0, 200);
    found.push({
      path: path.relative(root, real).split(path.sep).join("/"),
      line: range.start.line,
      character: range.start.character,
      ...(preview ? { preview } : {}),
    });
  }
  return { locations: found, outside };
}

export function diagnostics(raw: unknown[]): NonNullable<LanguageServiceResult["diagnostics"]> {
  const severities = ["error", "warning", "info", "hint"];
  return (
    raw as Array<{ range?: LspRange; severity?: number; message?: unknown; source?: unknown }>
  )
    .filter((item) => item?.range && typeof item.message === "string")
    .sort((a, b) => (a.severity ?? 1) - (b.severity ?? 1))
    .slice(0, MAX_DIAGNOSTICS)
    .map((item) => {
      const diagnostic: NonNullable<LanguageServiceResult["diagnostics"]>[number] = {
        from: item.range!.start,
        to: item.range!.end,
        severity: severities[(item.severity ?? 1) - 1] ?? "error",
        message: (item.message as string).slice(0, 1_000),
      };
      if (typeof item.source === "string") diagnostic.source = item.source.slice(0, 80);
      return diagnostic;
    });
}
