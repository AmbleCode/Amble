// Contains Apache-2.0 suggestion and progress work by Walter Erquinigo.
// Modified by Amble 2026-10-16. Retains no file writer.
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import type { ParsedDiffFile } from "@getpaseo/protocol/messages";
import { buildNumberedDiffHunks } from "@/utils/diff-layout";
import type { ReplacementSuggestion, ReviewProgressRecord } from "./persistence";

export interface StructuredReviewScope {
  serverId: string;
  workspaceId?: string | null;
  cwd: string;
  mode: "base" | "uncommitted";
  baseRef?: string | null;
}

export interface StructuredReviewSnapshot {
  scopeKey: string;
  revision: string;
  files: readonly (ParsedDiffFile & { contentRevision?: string })[];
}

export type SuggestionStatus = "current" | "stale" | "unavailable";
export const MAX_SUGGESTION_LINES = 200;
export const MAX_REPLACEMENT_LENGTH = 64 * 1024;

/** Scope always includes both project path and workspace; IDs are opaque. */
export function buildStructuredReviewScopeKey(
  input: StructuredReviewScope,
  branch: string | null,
): string {
  return JSON.stringify([
    "structured-review-v1",
    input.serverId,
    input.cwd,
    input.workspaceId ?? null,
    input.mode,
    input.baseRef ?? null,
    branch,
  ]);
}

export function buildStructuredReviewSnapshot(input: {
  scope: StructuredReviewScope;
  files: StructuredReviewSnapshot["files"];
  context?: { branch: string | null; revision: string } | null;
  available: boolean;
}): StructuredReviewSnapshot | null {
  if (
    !input.available ||
    !input.context ||
    !/^[a-f0-9]{64}$/.test(input.context.revision) ||
    !input.scope.serverId ||
    !input.scope.cwd
  )
    return null;
  return {
    scopeKey: buildStructuredReviewScopeKey(input.scope, input.context.branch),
    revision: input.context.revision,
    files: input.files,
  };
}

export function hashOriginalLines(lines: readonly string[]): string {
  // JSON preserves line boundaries, empty lines and trailing whitespace exactly.
  return bytesToHex(sha256(utf8ToBytes(JSON.stringify(lines))));
}

export function readOriginalRange(
  file: ParsedDiffFile,
  side: "old" | "new",
  startLine: number,
  endLine: number,
): string[] | null {
  if (
    !Number.isSafeInteger(startLine) ||
    !Number.isSafeInteger(endLine) ||
    startLine < 1 ||
    endLine < startLine ||
    endLine - startLine >= MAX_SUGGESTION_LINES ||
    (file.status && file.status !== "ok")
  )
    return null;
  const byLine = new Map<number, string>();
  for (const hunk of buildNumberedDiffHunks(file)) {
    for (const line of hunk.lines) {
      const cell = side === "old" ? line.oldCell : line.newCell;
      if (cell && cell.lineNumber >= startLine && cell.lineNumber <= endLine) {
        // Diff contents already exclude +/- prefixes. Do not strip real code.
        if (byLine.has(cell.lineNumber)) return null;
        byLine.set(cell.lineNumber, cell.content);
      }
    }
  }
  const result: string[] = [];
  for (let n = startLine; n <= endLine; n++) {
    const content = byLine.get(n);
    if (content === undefined) return null;
    result.push(content);
  }
  return result;
}

export function captureReplacementSuggestion(input: {
  snapshot: StructuredReviewSnapshot | null;
  filePath: string;
  side: "old" | "new";
  startLine: number;
  endLine: number;
  replacement: string;
  note?: string;
}): ReplacementSuggestion | null {
  const { snapshot } = input;
  if (!snapshot || input.side !== "new" || input.replacement.length > MAX_REPLACEMENT_LENGTH)
    return null;
  const file = snapshot.files.find((candidate) => candidate.path === input.filePath);
  if (!file?.contentRevision || !/^[a-f0-9]{64}$/.test(file.contentRevision) || file.isDeleted)
    return null;
  const originalLines = readOriginalRange(file, input.side, input.startLine, input.endLine);
  if (!originalLines) return null;
  return {
    version: 1,
    scopeKey: snapshot.scopeKey,
    revision: snapshot.revision,
    fileRevision: file.contentRevision,
    filePath: input.filePath,
    side: input.side,
    startLine: input.startLine,
    endLine: input.endLine,
    originalLines,
    originalHash: hashOriginalLines(originalLines),
    replacement: input.replacement,
    note: input.note ?? "",
  };
}

export function getSuggestionStatus(
  suggestion: ReplacementSuggestion,
  snapshot: StructuredReviewSnapshot | null,
): SuggestionStatus {
  if (!snapshot || suggestion.bindingAvailable === false) return "unavailable";
  const file = snapshot.files.find((candidate) => candidate.path === suggestion.filePath);
  if (!file?.contentRevision) return "unavailable";
  if (
    suggestion.scopeKey !== snapshot.scopeKey ||
    suggestion.revision !== snapshot.revision ||
    suggestion.fileRevision !== file.contentRevision
  )
    return "stale";
  const original = readOriginalRange(
    file,
    suggestion.side,
    suggestion.startLine,
    suggestion.endLine,
  );
  return original &&
    hashOriginalLines(original) === suggestion.originalHash &&
    hashOriginalLines(suggestion.originalLines) === suggestion.originalHash
    ? "current"
    : "stale";
}

/** Export as an ordinary review comment so old peers and existing send/clear stay compatible. */
export function formatSuggestionBody(note: string, suggestion: ReplacementSuggestion): string {
  const original = suggestion.originalLines.join("\n");
  const longestFence = Math.max(
    2,
    ...Array.from(`${original}\n${suggestion.replacement}`.matchAll(/`+/g), (m) => m[0].length),
  );
  const fence = "`".repeat(longestFence + 1);
  return [
    note.trim(),
    `Replacement suggestion: ${suggestion.startLine}-${suggestion.endLine}`,
    `Revision: ${suggestion.revision}; original SHA-256: ${suggestion.originalHash}`,
    `Reviewed original:\n${fence}\n${original}\n${fence}`,
    `${fence}suggestion\n${suggestion.replacement}\n${fence}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function currentReviewProgress(
  snapshot: StructuredReviewSnapshot | null,
  records: Readonly<Record<string, ReviewProgressRecord>>,
): { reviewed: number; total: number; paths: ReadonlySet<string> } {
  const paths = new Set<string>();
  const files =
    snapshot?.files.filter(
      (file) => file.contentRevision && (!file.status || file.status === "ok"),
    ) ?? [];
  for (const file of files) {
    const record = records[file.path];
    if (
      record?.scopeKey === snapshot?.scopeKey &&
      record?.revision === snapshot?.revision &&
      record.fileRevision === file.contentRevision
    )
      paths.add(file.path);
  }
  return { reviewed: paths.size, total: files.length, paths };
}

export function markReviewProgress(input: {
  snapshot: StructuredReviewSnapshot | null;
  filePath: string;
  reviewed: boolean;
  now: string;
  records: Readonly<Record<string, ReviewProgressRecord>>;
}): Record<string, ReviewProgressRecord> | null {
  const file = input.snapshot?.files.find((candidate) => candidate.path === input.filePath);
  if (!input.snapshot || !file?.contentRevision || (file.status && file.status !== "ok"))
    return null;
  if (input.reviewed)
    return {
      ...input.records,
      [input.filePath]: {
        scopeKey: input.snapshot.scopeKey,
        revision: input.snapshot.revision,
        fileRevision: file.contentRevision,
        reviewedAt: input.now,
      },
    };
  const records = { ...input.records };
  delete records[input.filePath];
  return records;
}
