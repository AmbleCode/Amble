import { parseDiff, highlightDiffFromHunks } from "../../../server/utils/diff-highlighter.js";
import type { ParsedDiffFile } from "@getpaseo/protocol/messages";

/** Raw patches and highlighted objects have different serialization costs. */
export function boundedReadResult<T>(result: T, maxBytes = 1048576): T {
  if (Buffer.byteLength(JSON.stringify(result)) > maxBytes)
    throw new Error("GIT_TOOLS_OUTPUT_LIMIT");
  return result;
}

/** Adapter to the existing DiffDocument contract; no additional source reads. */
export function parseRepositoryDiff(
  text: string,
  path: string,
  metadata: { originalPath?: string; binary?: boolean | null } = {},
): ParsedDiffFile | null {
  if (Buffer.byteLength(text) > 1048576) throw new Error("GIT_TOOLS_OUTPUT_LIMIT");
  const parsed = parseDiff(text).find((candidate) => candidate.path === path);
  if (!parsed) return null;
  // Reconstructed highlighting spans gaps between hunks. Bound that work as
  // well as input bytes; unhighlighted parsed hunks still render normally.
  const spans = [
    parsed.hunks.map((h) => [h.oldStart, h.oldStart + h.oldCount]),
    parsed.hunks.map((h) => [h.newStart, h.newStart + h.newCount]),
  ];
  const canHighlight =
    parsed.hunks.reduce((n, h) => n + h.lines.length, 0) <= 10000 &&
    spans.every(
      (ranges) =>
        !ranges.length ||
        Math.max(...ranges.map((r) => r[1]!)) - Math.min(...ranges.map((r) => r[0]!)) <= 20000,
    );
  return {
    ...(canHighlight ? highlightDiffFromHunks(parsed) : parsed),
    ...(metadata.originalPath ? { oldPath: metadata.originalPath } : {}),
    ...(metadata.binary === true ||
    /^Binary files .* differ$/m.test(text) ||
    /^GIT binary patch$/m.test(text)
      ? { status: "binary" as const }
      : {}),
  };
}
