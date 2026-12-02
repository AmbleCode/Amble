export interface DiffLine {
  type: "add" | "del" | "ctx";
  text: string;
}
export interface SkillDiff {
  lines: DiffLine[];
  added: number;
  removed: number;
  /** True when the files were too large for a line diff and the whole content is shown. */
  replacedWhole: boolean;
}

const MAX_LINES = 2000;

/** Full line diff (not a hunk summary) so the owner sees every changed line. */
export function diffSkillContent(before: string | null, after: string | null): SkillDiff {
  const a = before === null ? [] : before.split("\n");
  const b = after === null ? [] : after.split("\n");
  if (a.length > MAX_LINES || b.length > MAX_LINES) {
    const lines: DiffLine[] = [
      ...a.map((text) => ({ type: "del" as const, text })),
      ...b.map((text) => ({ type: "add" as const, text })),
    ];
    return { lines, added: b.length, removed: a.length, replacedWhole: true };
  }
  const width = b.length + 1;
  const table = new Uint16Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i * width + j] =
        a[i] === b[j]
          ? table[(i + 1) * width + j + 1]! + 1
          : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      lines.push({ type: "ctx", text: a[i]! });
      i++;
      j++;
    } else if (table[(i + 1) * width + j]! >= table[i * width + j + 1]!) {
      lines.push({ type: "del", text: a[i++]! });
    } else lines.push({ type: "add", text: b[j++]! });
  }
  while (i < a.length) lines.push({ type: "del", text: a[i++]! });
  while (j < b.length) lines.push({ type: "add", text: b[j++]! });
  return {
    lines,
    added: lines.filter((line) => line.type === "add").length,
    removed: lines.filter((line) => line.type === "del").length,
    replacedWhole: false,
  };
}
