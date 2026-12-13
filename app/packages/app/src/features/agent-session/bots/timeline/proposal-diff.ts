/**
 * What a proposal would change, as a line diff. A new skill or memory is compared with nothing, so
 * every line is added; a proposal that matches an existing record shows the lines it replaces. Pure
 * and bounded: a long file is cut at the visible limit instead of filling the transcript.
 */
export type ProposalChange = "same" | "add" | "remove";

export interface ProposalDiffLine {
  change: ProposalChange;
  text: string;
}

export interface ProposalDiff {
  lines: ProposalDiffLine[];
  /** Lines beyond the visible limit were left out. */
  truncated: boolean;
}

export const PROPOSAL_DIFF_LIMIT = 400;

function linesOf(text: string): string[] {
  const normalized = text.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/**
 * A longest-common-subsequence diff. Work is bounded by `PROPOSAL_DIFF_LIMIT` on both sides, so a
 * hostile or huge proposal can never make the page slow; the rest is reported as truncated.
 */
export function proposalDiff(before: string | null, after: string): ProposalDiff {
  const a = linesOf(before ?? "").slice(0, PROPOSAL_DIFF_LIMIT);
  const b = linesOf(after).slice(0, PROPOSAL_DIFF_LIMIT);
  const truncated = linesOf(after).length > PROPOSAL_DIFF_LIMIT;
  if (!before) return { lines: b.map((text) => ({ change: "add", text })), truncated };
  const rows = a.length + 1;
  const columns = b.length + 1;
  const table = new Uint16Array(rows * columns);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * columns + j] =
        a[i] === b[j]
          ? table[(i + 1) * columns + j + 1]! + 1
          : Math.max(table[(i + 1) * columns + j]!, table[i * columns + j + 1]!);
    }
  }
  const lines: ProposalDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      lines.push({ change: "same", text: a[i]! });
      i += 1;
      j += 1;
      continue;
    }
    if (table[(i + 1) * columns + j]! >= table[i * columns + j + 1]!) {
      lines.push({ change: "remove", text: a[i]! });
      i += 1;
    } else {
      lines.push({ change: "add", text: b[j]! });
      j += 1;
    }
  }
  for (; i < a.length; i++) lines.push({ change: "remove", text: a[i]! });
  for (; j < b.length; j++) lines.push({ change: "add", text: b[j]! });
  return { lines, truncated };
}

/** The character a reader sees in front of each line; color is never the only signal. */
export function proposalDiffPrefix(change: ProposalChange): string {
  return change === "add" ? "+" : change === "remove" ? "-" : " ";
}
