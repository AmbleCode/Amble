import type { TerminalView } from "./contracts.js";
import { displayWidth, fitText } from "./presentation.js";

export interface RenderLine {
  text: string;
  tone?: "heading" | "muted" | "accent" | "selected";
}

const tones = {
  heading: "\x1b[1m",
  muted: "\x1b[2m",
  accent: "\x1b[1;36m",
  selected: "\x1b[7m",
};

export function paint(line: RenderLine, width: number, color: boolean): string {
  const text = fitText(line.text, width);
  return color && line.tone ? `${tones[line.tone]}${text}\x1b[0m` : text;
}

export function header(view: TerminalView): RenderLine[] {
  return [
    { text: `  Amble / ${view.title}${view.subject ? ` · ${view.subject}` : ""}`, tone: "accent" },
    { text: `  ${view.context}`, tone: "muted" },
    { text: `  ${view.status}`, tone: "muted" },
  ];
}

export function shortcuts(width: number, picker: boolean): string {
  if (picker)
    return width < 60
      ? "↑↓ · Enter · Esc · Pg↑↓ details"
      : "↑↓ choose   Enter select   Esc back   PgUp/PgDn details";
  return width < 68
    ? "/ actions · Pg↑↓ · Esc · ^C exit"
    : "/ actions   Tab complete   PgUp/PgDn scroll   Esc stop   Ctrl+C exit";
}

export function prompt(
  draft: string[],
  cursor: number,
  width: number,
  picker: boolean,
): { line: RenderLine; column: number } {
  const prefix = picker ? "  / " : "  ❯ ";
  const visibleChar = (char: string) => {
    if (char === "\n") return "↵";
    if (char === "\t") return "  ";
    return char;
  };
  const available = Math.max(1, width - prefix.length - 1);
  let start = cursor;
  let used = 0;
  while (start > 0) {
    const size = displayWidth(visibleChar(draft[start - 1]!));
    if (used + size > available) break;
    used += size;
    start--;
  }
  const shown = draft.slice(start).map(visibleChar).join("");
  const cursorWidth = displayWidth(draft.slice(start, cursor).map(visibleChar).join(""));
  return {
    line: {
      text:
        prefix +
        (shown || (picker ? "Search actions or names…" : "What would you like to work on?")),
      tone: shown ? undefined : "muted",
    },
    column: Math.min(width, prefix.length + cursorWidth + 1),
  };
}
