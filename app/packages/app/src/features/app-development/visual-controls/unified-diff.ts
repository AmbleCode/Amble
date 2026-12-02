// Minimal line-oriented unified diff. The change set is small and the output is
// read by a person, so a straightforward LCS with three lines of context is
// enough; there is no need for a diff library.

interface DiffOp {
  type: "context" | "add" | "remove";
  line: string;
}

const CONTEXT_LINES = 3;

function splitLines(text: string): string[] {
  if (text.length === 0) return [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function buildLcsTable(before: string[], after: string[]): number[][] {
  const table: number[][] = [];
  for (let i = 0; i <= before.length; i += 1) {
    table.push(Array.from({ length: after.length + 1 }, () => 0));
  }
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      if (before[i] === after[j]) {
        table[i][j] = table[i + 1][j + 1] + 1;
      } else {
        table[i][j] = Math.max(table[i + 1][j], table[i][j + 1]);
      }
    }
  }
  return table;
}

function buildOps(before: string[], after: string[]): DiffOp[] {
  const table = buildLcsTable(before, after);
  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < before.length && j < after.length) {
    if (before[i] === after[j]) {
      ops.push({ type: "context", line: before[i] });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      ops.push({ type: "remove", line: before[i] });
      i += 1;
    } else {
      ops.push({ type: "add", line: after[j] });
      j += 1;
    }
  }
  while (i < before.length) {
    ops.push({ type: "remove", line: before[i] });
    i += 1;
  }
  while (j < after.length) {
    ops.push({ type: "add", line: after[j] });
    j += 1;
  }
  return ops;
}

function trimToHunk(ops: DiffOp[]): { ops: DiffOp[]; start: number } | null {
  const firstChange = ops.findIndex((op) => op.type !== "context");
  if (firstChange === -1) return null;
  let lastChange = firstChange;
  for (let index = ops.length - 1; index >= firstChange; index -= 1) {
    if (ops[index].type !== "context") {
      lastChange = index;
      break;
    }
  }
  const start = Math.max(0, firstChange - CONTEXT_LINES);
  const end = Math.min(ops.length, lastChange + CONTEXT_LINES + 1);
  return { ops: ops.slice(start, end), start };
}

function countLines(ops: DiffOp[], side: "old" | "new"): number {
  let count = 0;
  for (const op of ops) {
    if (op.type === "context") count += 1;
    else if (side === "old" && op.type === "remove") count += 1;
    else if (side === "new" && op.type === "add") count += 1;
  }
  return count;
}

/**
 * Render a unified diff. Returns an empty string when the two texts are equal,
 * which is the signal that a change set produced no reviewable output.
 */
export function unifiedDiff(beforeText: string, afterText: string, path: string): string {
  const before = splitLines(beforeText);
  const after = splitLines(afterText);
  const ops = buildOps(before, after);
  const hunk = trimToHunk(ops);
  if (!hunk) return "";

  const prefixOps = ops.slice(0, hunk.start);
  const oldCount = countLines(hunk.ops, "old");
  const newCount = countLines(hunk.ops, "new");
  const oldStart = countLines(prefixOps, "old") + 1;
  const newStart = countLines(prefixOps, "new") + 1;

  const lines = [`--- a/${path}`, `+++ b/${path}`];
  lines.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
  for (const op of hunk.ops) {
    lines.push(`${markerFor(op.type)}${op.line}`);
  }
  return `${lines.join("\n")}\n`;
}

function markerFor(type: DiffOp["type"]): string {
  if (type === "add") return "+";
  if (type === "remove") return "-";
  return " ";
}
