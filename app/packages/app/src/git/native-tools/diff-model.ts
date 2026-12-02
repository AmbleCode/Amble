import type { GitToolsDiff, GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import type { ParsedDiffFile } from "@getpaseo/protocol/messages";

export function filesOnSide(snapshot: GitToolsSnapshot, side: "staged" | "working") {
  return snapshot.files.filter((file) => {
    const code = side === "staged" ? file.indexStatus : file.workingStatus;
    if (side === "staged") return !file.conflict && !["", " ", "?", "!", "."].includes(code);
    return file.conflict || !["", " ", "!", "."].includes(code) || file.indexStatus === "?";
  });
}

export interface ReviewHunk {
  id: string;
  header: string;
  text: string;
  lines?: GitToolsDiff["hunks"][number]["lines"];
}
export interface ReviewLine {
  key: string;
  text: string;
  hostId?: string;
  lineNumber?: number;
}
export function selectableLineIds(diff: GitToolsDiff): string[] {
  if (
    /^(old mode|new mode|GIT binary patch)/mu.test(diff.text) ||
    diff.text.includes("Binary files") ||
    /^(new|deleted) file mode (?!100(?:644|755)$)/mu.test(diff.text)
  )
    return [];
  return reviewHunks(diff).flatMap((hunk) =>
    reviewLines(hunk).flatMap((line) => (line.hostId ? [line.hostId] : [])),
  );
}
/** Match supplied host IDs to displayed changes; ambiguous metadata stays read-only. */
export function reviewLines(hunk: ReviewHunk): ReviewLine[] {
  const header = hunk.header.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/u);
  const body = hunk.text.split("\n");
  if (body[0] === hunk.header) body.shift();
  const metadata = hunk.lines ?? [];
  const ids = new Set(metadata.map((line) => line.id));
  const byPosition = new Map(
    metadata.map((line) => [
      JSON.stringify([line.kind, line.kind === "add" ? line.newLine : line.oldLine, line.text]),
      line,
    ]),
  );
  let oldLine = Number(header?.[1]);
  let newLine = Number(header?.[2]);
  let matched = 0;
  const result = body.map((text, index): ReviewLine => {
    let kind: "add" | "remove" | null = null;
    if (text[0] === "+") kind = "add";
    else if (text[0] === "-") kind = "remove";
    const metadataLine = kind
      ? byPosition.get(JSON.stringify([kind, kind === "add" ? newLine : oldLine, text.slice(1)]))
      : undefined;
    const hostId = metadataLine?.id;
    if (hostId) matched += 1;
    if (text[0] === " " || text[0] === "-") oldLine += 1;
    if (text[0] === " " || text[0] === "+") newLine += 1;
    const line: ReviewLine = { key: `${hunk.id}:${index}`, text };
    if (hostId) {
      line.hostId = hostId;
      line.lineNumber = metadataLine?.kind === "add" ? metadataLine.newLine : metadataLine?.oldLine;
    }
    return line;
  });
  if (
    !header ||
    matched !== metadata.length ||
    ids.size !== metadata.length ||
    byPosition.size !== metadata.length
  )
    return result.map(({ key, text }) => ({ key, text }));
  return result;
}
/** Render host-addressed hunks without ever manufacturing a patch or operation ID. */
export function reviewHunks(diff: GitToolsDiff): ReviewHunk[] {
  const lines = diff.text.split("\n");
  const starts = lines.flatMap((line, index) =>
    /^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/u.test(line) ? [index] : [],
  );
  if (starts.length !== diff.hunks.length) return [];
  return diff.hunks.flatMap((hunk, index) => {
    const start = starts[index];
    if (lines[start] !== hunk.header) return [];
    return [{ ...hunk, text: lines.slice(start, starts[index + 1] ?? lines.length).join("\n") }];
  });
}

/** Display adapter only; mutations continue to use the original host-issued IDs. */
export function reviewDiffFile(diff: GitToolsDiff, originalPath?: string): ParsedDiffFile {
  const hunks = reviewHunks(diff).map((hunk): ParsedDiffFile["hunks"][number] => {
    const header = hunk.header.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/u)!;
    const lines: ParsedDiffFile["hunks"][number]["lines"] = [
      { type: "header", content: hunk.header },
    ];
    lines.push(
      ...hunk.text
        .split("\n")
        .slice(1)
        .flatMap((line): ParsedDiffFile["hunks"][number]["lines"] => {
          const type = { "+": "add", "-": "remove", " ": "context" }[line[0]];
          if (type) return [{ type: type as "add" | "remove" | "context", content: line.slice(1) }];
          if (line.startsWith("\\")) return [{ type: "header", content: line }];
          return [];
        }),
    );
    return {
      oldStart: Number(header[1]),
      oldCount: Number(header[2] ?? 1),
      newStart: Number(header[3]),
      newCount: Number(header[4] ?? 1),
      lines,
    };
  });
  return {
    path: diff.path,
    ...(originalPath ? { oldPath: originalPath } : {}),
    isNew: /^new file mode /mu.test(diff.text),
    isDeleted: /^deleted file mode /mu.test(diff.text),
    additions: hunks.reduce(
      (total, hunk) => total + hunk.lines.filter((line) => line.type === "add").length,
      0,
    ),
    deletions: hunks.reduce(
      (total, hunk) => total + hunk.lines.filter((line) => line.type === "remove").length,
      0,
    ),
    hunks,
    status: /^Binary files .* differ$|^GIT binary patch$/mu.test(diff.text) ? "binary" : "ok",
  };
}
