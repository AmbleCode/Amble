/**
 * The Markdown engine draws no formulas, but it does let the app draw links and code blocks. This
 * finds each formula with the app's own math rules and leaves one of those in its place: a link for
 * a formula inside a line, a fenced block for one on its own lines. Where nothing draws them, the
 * formula is escaped instead so its source reads exactly as written.
 */
import type { MathSpan } from "@/utils/markdown-math";
import { createMarkdownParser } from "@/utils/markdown-parser";

export const MATH_LINK_SCHEME = "amble-math:";
export const MATH_FENCE_LANGUAGE = "amble-math";

export interface MathSourceFormula {
  tex: string;
  /** The formula as written, delimiters included. */
  source: string;
  /** Typeset in TeX display style. */
  display: boolean;
}

export interface MathSourceResult {
  markdown: string;
  /** Indexed by the number each placeholder carries. */
  formulas: MathSourceFormula[];
}

type Parser = ReturnType<typeof createMarkdownParser>;
type Token = ReturnType<Parser["parse"]>[number];

interface Edit {
  start: number;
  end: number;
  text: string;
}

interface Document {
  source: string;
  lines: string[];
  lineStarts: number[];
}

/** How far into each line the blocks before this one reach, so equal table cells stay apart. */
type LineCursors = Map<number, number>;

let parser: Parser | null = null;

function escapeText(text: string): string {
  return text.replace(/[!-/:-@[-`{-~]/g, "\\$&");
}

function isMath(token: Token): boolean {
  return token.type === "math_inline" || token.type === "math_block";
}

function readDocument(markdown: string): Document {
  const source = markdown.replace(/\r\n?/g, "\n");
  const lines = source.split("\n");
  const lineStarts: number[] = [];
  let offset = 0;
  for (const line of lines) {
    lineStarts.push(offset);
    offset += line.length + 1;
  }
  return { source, lines, lineStarts };
}

/** Where each line of a block's text starts in the document. */
function locateInline(
  document: Document,
  content: string,
  firstLine: number,
  cursors: LineCursors,
): Array<{ start: number; length: number; at: number | null }> {
  let start = 0;
  return content.split("\n").map((text, index) => {
    const line = firstLine + index;
    const column = document.lines[line]?.indexOf(text, cursors.get(line) ?? 0) ?? -1;
    if (column >= 0) cursors.set(line, column + text.length);
    const located = {
      start,
      length: text.length,
      at: column < 0 ? null : document.lineStarts[line] + column,
    };
    start += text.length + 1;
    return located;
  });
}

function documentOffset(located: ReturnType<typeof locateInline>, offset: number): number | null {
  const line = located.findLast((candidate) => candidate.start <= offset);
  if (!line || line.at === null || offset - line.start > line.length) return null;
  return line.at + offset - line.start;
}

/** The document range of an inline formula, or null where it cannot be told apart. */
function inlineRange(
  document: Document,
  located: ReturnType<typeof locateInline>,
  token: Token,
): { start: number; end: number } | null {
  const span = token.meta as MathSpan | null;
  if (!span) return null;
  const start = documentOffset(located, span.from);
  const last = documentOffset(located, span.to - 1);
  if (start === null || last === null) return null;
  const end = last + 1;
  const written = document.source.slice(start, end);
  const matches = token.markup.includes("\n")
    ? written.startsWith(token.markup.slice(0, 2)) && written.endsWith(token.markup.slice(-2))
    : written === token.markup;
  return matches ? { start, end } : null;
}

/** The document range of a formula on its own lines, and what its later lines must start with. */
function blockRange(
  document: Document,
  token: Token,
): { start: number; end: number; continuation: string } | null {
  if (!token.map) return null;
  const [first, after] = token.map;
  const last = after - 1;
  const dollars = token.markup.startsWith("$$");
  const open = document.lines[first].indexOf(dollars ? "$$" : "\\[");
  const close = document.lines[last].lastIndexOf(dollars ? "$$" : "\\]");
  if (open < 0 || close < 0) return null;
  // A list marker opens its item once; later lines of the item are indented to match.
  const continuation = document.lines[first]
    .slice(0, open)
    .replace(/(?:[-*+]|\d{1,9}[.)])(?=\s)/g, (marker) => " ".repeat(marker.length));
  return {
    start: document.lineStarts[first] + open,
    end: document.lineStarts[last] + close + 2,
    continuation,
  };
}

export function replaceMarkdownMath(
  markdown: string,
  mode: "placeholders" | "source",
  /** The text before the renderer's own source edits. */
  original: string = markdown,
): MathSourceResult {
  const formulas: MathSourceFormula[] = [];
  if (!markdown.includes("$") && !markdown.includes("\\(") && !markdown.includes("\\[")) {
    return { markdown, formulas };
  }
  parser ??= createMarkdownParser({ linkify: false });
  const document = readDocument(markdown);
  const edits: Edit[] = [];
  const cursors: LineCursors = new Map();
  // The renderer escapes `||` for its spoiler syntax, which would reach TeX as a different symbol.
  const restoreBars = (text: string) =>
    original.includes("\\|\\|") ? text : text.replaceAll("\\|\\|", "||");

  function addFormula(token: Token, display: boolean): number {
    formulas.push({
      tex: restoreBars(token.content),
      source: restoreBars(token.markup),
      display,
    });
    return formulas.length - 1;
  }

  function replaceBlock(token: Token): void {
    const range = blockRange(document, token);
    if (!range) return;
    const { start, end, continuation } = range;
    const text =
      mode === "source"
        ? token.markup.split("\n").map(escapeText).join(`\n${continuation}`)
        : [
            `\`\`\`${MATH_FENCE_LANGUAGE}`,
            `${continuation}${addFormula(token, true)}`,
            `${continuation}\`\`\``,
          ].join("\n");
    edits.push({ start, end, text });
  }

  function replaceInline(block: Token, firstLine: number): void {
    const located = locateInline(document, block.content, firstLine, cursors);
    let linkDepth = 0;
    for (const token of block.children ?? []) {
      if (token.type === "link_open") linkDepth += 1;
      if (token.type === "link_close") linkDepth -= 1;
      if (!isMath(token)) continue;
      const range = inlineRange(document, located, token);
      if (!range) continue;
      // A link cannot hold another link, so a formula in a link label stays as source.
      if (mode === "source" || linkDepth > 0) {
        const written = document.source.slice(range.start, range.end);
        edits.push({ ...range, text: written.split("\n").map(escapeText).join("\n") });
        continue;
      }
      const index = addFormula(token, token.type === "math_block");
      // `!` before the placeholder would turn it into an image.
      const bang = document.source[range.start - 1] === "!";
      edits.push({
        start: bang ? range.start - 1 : range.start,
        end: range.end,
        text: `${bang ? "\\!" : ""}[](${MATH_LINK_SCHEME}${index})`,
      });
    }
  }

  let map: [number, number] | null = null;
  for (const token of parser.parse(document.source, {})) {
    if (token.map) map = token.map;
    if (token.type === "math_block") replaceBlock(token);
    else if (token.type === "inline" && map) replaceInline(token, map[0]);
  }
  if (edits.length === 0) return { markdown, formulas };

  let result = document.source;
  // Hermes has no `toSorted`; copy before sorting edits from the end.
  for (const edit of [...edits].sort((a, b) => b.start - a.start)) {
    result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  }
  return { markdown: result, formulas };
}
