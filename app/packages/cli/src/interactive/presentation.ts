import { hideProductCodes } from "@getpaseo/protocol/visible-text";
import { stripVTControlCharacters } from "node:util";
import type { AgentTimelineItem } from "@getpaseo/protocol/agent-types";

// Host/provider text must never be interpreted as terminal escape sequences.
export function terminalText(value: string): string {
  return stripVTControlCharacters(value).replace(/\p{Cc}/gu, (char) =>
    char === "\n" || char === "\t" ? char : "",
  );
}

export function timelineLines(item: AgentTimelineItem): string[] {
  switch (item.type) {
    case "user_message":
      return ["", "You", ...item.text.split("\n")];
    case "assistant_message":
      return ["", "Agent", ...item.text.split("\n")];
    case "reasoning":
      return ["", "Thinking", ...item.text.split("\n")];
    case "tool_call":
      return [`  ${item.name} · ${item.status}`];
    case "todo":
      return [
        "Tasks",
        ...item.items.map((task) => `  ${task.completed ? "[x]" : "[ ]"} ${task.text}`),
      ];
    case "error":
      return [`Error: ${hideProductCodes(item.message)}`];
    case "notification":
      return [`${item.level}: ${hideProductCodes(item.message)}`];
    case "compaction":
      return [
        item.status === "loading"
          ? "Compacting conversation…"
          : "Conversation compacted by the provider",
      ];
    default:
      return [];
  }
}

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function fitText(text: string, columns: number): string {
  const clean = terminalText(text).replace(/[\n\t]/g, " ");
  const width = Math.max(0, columns);
  if (displayWidth(clean) <= width) return clean;
  if (width < 2) return width ? "…" : "";
  let result = "";
  for (const { segment } of segmenter.segment(clean)) {
    if (displayWidth(result + segment) > width - 1) break;
    result += segment;
  }
  return result + "…";
}

export function compactPath(value: string): string {
  const clean = terminalText(value);
  const parts = clean.split(/[\\/]/).filter(Boolean);
  if (parts.length <= 2) return clean;
  const separator = clean.includes("\\") ? "\\" : "/";
  return `…${separator}${parts.slice(-2).join(separator)}`;
}
const wideRanges: Array<[number, number]> = [
  [0x1100, 0x115f],
  [0x2329, 0x232a],
  [0x2e80, 0xa4cf],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe10, 0xfe6f],
  [0xff01, 0xff60],
  [0xffe0, 0xffe6],
  [0x20000, 0x3fffd],
];

export function displayWidth(text: string): number {
  return Array.from(segmenter.segment(terminalText(text)), ({ segment }) => {
    if (/^\p{Mark}+$/u.test(segment)) return 0;
    const code = segment.codePointAt(0)!;
    return /\p{Extended_Pictographic}/u.test(segment) ||
      wideRanges.some(([min, max]) => code >= min && code <= max)
      ? 2
      : 1;
  }).reduce<number>((sum, width) => sum + width, 0);
}

export function wrapLines(lines: string[], columns: number): string[] {
  const width = Math.max(1, columns);
  return lines.flatMap((line) =>
    terminalText(line)
      .split("\n")
      .flatMap((part) => {
        const chars = Array.from(
          segmenter.segment(part.replace(/\t/g, "  ")),
          ({ segment }) => segment,
        );
        if (!chars.length) return [""];
        const result: string[] = [];
        let row = "";
        let used = 0;
        for (const char of chars) {
          const size = displayWidth(char);
          if (size > width) continue;
          if (used + size > width) {
            result.push(row);
            row = "";
            used = 0;
          }
          row += char;
          used += size;
        }
        if (row) result.push(row);
        return result;
      }),
  );
}
