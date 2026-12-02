import { createHash } from "node:crypto";

const digest = (text: string) => createHash("sha256").update(text).digest("hex");
export interface ChangedLine {
  id: string;
  kind: "add" | "remove";
  text: string;
  oldLine?: number;
  newLine?: number;
}
interface PatchLine {
  marker: string;
  text: string;
  noNewline: boolean;
  change?: ChangedLine;
}
interface Hunk {
  id: string;
  header: string;
  oldStart: number;
  newStart: number;
  lines: PatchLine[];
}

/** Parse only actual unified headers. IDs identify host output, never client patch text. */
export function parsePatch(text: string): { prefix: string; hunks: Hunk[] } {
  const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@.*$/gm;
  const matches = [...text.matchAll(header)];
  const prefix = matches.length ? text.slice(0, matches[0]!.index) : text;
  const hunks = matches.map((match, h) => {
    const chunk = text.slice(match.index, matches[h + 1]?.index ?? text.length);
    const id = digest(`${h}\0${chunk}`);
    let oldLine = Number(match[1]);
    let newLine = Number(match[3]);
    const lines: PatchLine[] = [];
    for (const [i, row] of chunk.split("\n").slice(1).entries()) {
      if (row === "\\ No newline at end of file") {
        if (lines.length) lines[lines.length - 1]!.noNewline = true;
        continue;
      }
      const marker = row[0];
      if (!marker || ![" ", "+", "-"].includes(marker)) continue;
      const change: ChangedLine | undefined =
        marker === " "
          ? undefined
          : {
              id: digest(`${id}\0${i}\0${row}`),
              kind: marker === "+" ? "add" : "remove",
              text: row.slice(1),
              ...(marker === "-" ? { oldLine } : { newLine }),
            };
      lines.push({ marker, text: row.slice(1), noNewline: false, change });
      if (marker !== "+") oldLine++;
      if (marker !== "-") newLine++;
    }
    return { id, header: match[0], oldStart: Number(match[1]), newStart: Number(match[3]), lines };
  });
  return { prefix, hunks };
}

/** Generate a forward patch for the selected transformation, including reverse selections. */
export function selectedLinePatch(text: string, ids: string[], reverse: boolean): string {
  const parsed = parsePatch(text);
  assertLinePatchSupported(text);
  const requested = new Set(ids);
  const all = parsed.hunks.flatMap((h) => h.lines.flatMap((l) => (l.change ? [l.change.id] : [])));
  if (!requested.size || requested.size !== ids.length || ids.some((id) => !all.includes(id)))
    throw new Error("GIT_TOOLS_INVALID_LINE");
  let prefix = parsed.prefix.replace(/^index .*\n/m, "");
  const from = /^--- (.+)$/m.exec(prefix)?.[1];
  const to = /^\+\+\+ (.+)$/m.exec(prefix)?.[1];
  if (!from || !to) throw new Error("GIT_TOOLS_LINE_UNSUPPORTED");
  const newFile = from === "/dev/null";
  const deletedFile = to === "/dev/null";
  const complete = requested.size === all.length;
  if (newFile && !reverse) {
    const selected = parsed.hunks.flatMap((h) =>
      h.lines.filter((l) => l.change && requested.has(l.change.id)),
    );
    return (
      prefix +
      `@@ -0,0 +1,${selected.length} @@\n` +
      selected
        .map((l) => "+" + l.text + "\n" + (l.noNewline ? "\\ No newline at end of file\n" : ""))
        .join("")
    );
  }
  if (reverse) {
    const source = to === "/dev/null" ? "/dev/null" : to.replace(/^("?)b\//, "$1a/");
    const target = from === "/dev/null" ? "/dev/null" : from.replace(/^("?)a\//, "$1b/");
    prefix = prefix
      .replace(/^--- .+$/m, `--- ${source}`)
      .replace(/^\+\+\+ .+$/m, `+++ ${target}`)
      .replace(/^new file mode /m, "deleted file mode ")
      .replace(/^deleted file mode /m, newFile ? "deleted file mode " : "new file mode ");
  }
  if (!complete && ((newFile && reverse) || (deletedFile && !reverse))) {
    prefix = prefix.replace(/^(new|deleted) file mode .*\n/m, "");
    const source = reverse ? to : from;
    prefix = prefix.replace(/^\+\+\+ .+$/m, `+++ ${source.replace(/^("?)[ab]\//, "$1b/")}`);
  }
  const body = selectedHunks(parsed.hunks, requested, reverse);
  return prefix + body;
}

function patchMarker(marker: string, reverse: boolean): string {
  if (!reverse) return marker;
  if (marker === "+") return "-";
  if (marker === "-") return "+";
  return " ";
}
function selectedRows(h: Hunk, requested: Set<string>, reverse: boolean): PatchLine[] | null {
  const rows: PatchLine[] = [];
  let hasSelection = false;
  for (const l of h.lines) {
    const marker = patchMarker(l.marker, reverse);
    const selected = !!l.change && requested.has(l.change.id);
    hasSelection ||= selected;
    if (marker === "+" && !selected) continue;
    rows.push({ ...l, marker: marker === "-" && !selected ? " " : marker });
  }
  return hasSelection ? rows : null;
}
function preserveNewlines(rows: PatchLine[]): void {
  // An original final line retained before a selected insertion needs a
  // newline on the destination side. A context EOF marker would concatenate
  // the insertion; represent that exact newline conversion explicitly.
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (
      !row.noNewline ||
      row.marker === "-" ||
      !rows.slice(i + 1).some((next) => next.marker !== "-")
    )
      continue;
    if (row.marker === " ") {
      rows.splice(i, 1, { ...row, marker: "-" }, { ...row, marker: "+", noNewline: false });
      i++;
    } else row.noNewline = false;
  }
}

function selectedHunks(hunks: Hunk[], requested: Set<string>, reverse: boolean): string {
  let delta = 0;
  let body = "";
  for (const h of hunks) {
    const rows = selectedRows(h, requested, reverse);
    if (!rows) continue;
    preserveNewlines(rows);
    const oldCount = rows.filter((l) => l.marker !== "+").length;
    const newCount = rows.filter((l) => l.marker !== "-").length;
    const sourceStart = reverse ? h.newStart : h.oldStart;
    const oldStart = oldCount ? Math.max(1, sourceStart) : sourceStart;
    const newStart = newCount
      ? Math.max(1, sourceStart + delta)
      : Math.max(0, sourceStart + delta - 1);
    body += `@@ -${oldStart},${oldCount} +${newStart},${newCount} @@\n`;
    body += rows
      .map((l) => l.marker + l.text + "\n" + (l.noNewline ? "\\ No newline at end of file\n" : ""))
      .join("");
    delta += newCount - oldCount;
  }
  return body;
}

function assertLinePatchSupported(text: string): void {
  if (
    /^(old mode|new mode|GIT binary patch)/m.test(text) ||
    text.includes("Binary files") ||
    /^(new|deleted) file mode (?!100(?:644|755)$)/m.test(text)
  )
    throw new Error("GIT_TOOLS_LINE_UNSUPPORTED");
}
