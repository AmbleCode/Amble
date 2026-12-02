const CONTEXT = 3;
const MAX_CELLS = 4_000_000;

interface Op {
  t: " " | "-" | "+";
  line: string;
}

function lines(text: string): string[] {
  if (!text) return [];
  const parts = text.split("\n");
  if (parts[parts.length - 1] === "") parts.pop();
  return parts;
}

function middle(x: string[], y: string[]): Op[] {
  const out: Op[] = [];
  if (x.length * y.length > MAX_CELLS || !x.length || !y.length) {
    for (const line of x) out.push({ t: "-", line });
    for (const line of y) out.push({ t: "+", line });
    return out;
  }
  const w = y.length + 1;
  const table = new Uint32Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      table[i * w + j] =
        x[i] === y[j]
          ? table[(i + 1) * w + j + 1]! + 1
          : Math.max(table[(i + 1) * w + j]!, table[i * w + j + 1]!);
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      out.push({ t: " ", line: x[i]! });
      i++;
      j++;
    } else if (table[(i + 1) * w + j]! >= table[i * w + j + 1]!) {
      out.push({ t: "-", line: x[i++]! });
    } else {
      out.push({ t: "+", line: y[j++]! });
    }
  }
  while (i < x.length) out.push({ t: "-", line: x[i++]! });
  while (j < y.length) out.push({ t: "+", line: y[j++]! });
  return out;
}

function script(a: string[], b: string[]): Op[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const out: Op[] = a.slice(0, start).map((line) => ({ t: " ", line }));
  const x = a.slice(start, endA);
  const y = b.slice(start, endB);
  out.push(...middle(x, y));
  for (const line of a.slice(endA)) out.push({ t: " ", line });
  return out;
}

/** Pure unified diff of two UTF-8 texts. Callers bound input size. */
export function unifiedDiff(path: string, before: string | null, after: string | null): string {
  const ops = script(lines(before ?? ""), lines(after ?? ""));
  const changed: number[] = [];
  ops.forEach((op, i) => {
    if (op.t !== " ") changed.push(i);
  });
  const out = [
    `--- ${before === null ? "/dev/null" : `a/${path}`}`,
    `+++ ${after === null ? "/dev/null" : `b/${path}`}`,
  ];
  let k = 0;
  while (k < changed.length) {
    const first = Math.max(0, changed[k]! - CONTEXT);
    let last = Math.min(ops.length - 1, changed[k]! + CONTEXT);
    while (k + 1 < changed.length && changed[k + 1]! - CONTEXT <= last + 1) {
      k++;
      last = Math.min(ops.length - 1, changed[k]! + CONTEXT);
    }
    k++;
    let oldStart = 1;
    let newStart = 1;
    for (let i = 0; i < first; i++) {
      if (ops[i]!.t !== "+") oldStart++;
      if (ops[i]!.t !== "-") newStart++;
    }
    const slice = ops.slice(first, last + 1);
    const oldCount = slice.filter((o) => o.t !== "+").length;
    const newCount = slice.filter((o) => o.t !== "-").length;
    out.push(
      `@@ -${oldCount ? oldStart : oldStart - 1},${oldCount} +${newCount ? newStart : newStart - 1},${newCount} @@`,
    );
    for (const op of slice) out.push(op.t + op.line);
  }
  return out.join("\n") + "\n";
}
