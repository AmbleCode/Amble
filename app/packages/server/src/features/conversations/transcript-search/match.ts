import { createContext, Script } from "node:vm";

export type Range = [number, number];
const SNIPPET_CHARS = 240;
const LEAD_CHARS = 70;
const MAX_HIGHLIGHTS = 8;
const WORD = /[\p{L}\p{N}]+/gu;

/** The words of a `words` query, as the index splits them. */
export function queryWords(query: string): string[] {
  return [...new Set(query.toLowerCase().match(WORD) ?? [])].slice(0, 16);
}

export function wordExpression(word: string): string {
  return `"${word}"*`;
}

/** Where words beginning with a query word sit in `text`. Accents are ignored, as in the index. */
export function wordRanges(text: string, words: readonly string[]): Range[] {
  const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const wanted = words.map(fold);
  const ranges: Range[] = [];
  for (const found of text.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) {
    if (!wanted.some((word) => fold(found[0]).startsWith(word))) continue;
    ranges.push([found.index, found.index + found[0].length]);
    if (ranges.length >= 64) break;
  }
  return ranges;
}

/** A window of `text` around its first match, with the match offsets moved into it. */
export function excerpt(text: string, ranges: readonly Range[]) {
  const first = ranges[0]?.[0] ?? 0;
  const start = Math.max(0, first - LEAD_CHARS);
  const end = Math.min(text.length, start + SNIPPET_CHARS);
  const lead = start > 0 ? "…" : "";
  // One character for one character, so offsets survive.
  const body = text.slice(start, end).replace(/[\r\n\t]/g, " ");
  const highlights: Range[] = [];
  for (const [from, to] of ranges) {
    if (from >= end || to <= start || highlights.length >= MAX_HIGHLIGHTS) continue;
    highlights.push([
      Math.max(from, start) - start + lead.length,
      Math.min(to, end) - start + lead.length,
    ]);
  }
  return { snippet: `${lead}${body}${end < text.length ? "…" : ""}`, highlights };
}

export class PatternError extends Error {
  readonly code: "invalid_pattern" | "pattern_too_slow";
  constructor(code: "invalid_pattern" | "pattern_too_slow") {
    super(code);
    this.code = code;
  }
}

/**
 * Matches many texts against a typed pattern or a literal. A pattern runs inside `vm` with a time
 * limit, which also interrupts a backtracking expression that would otherwise stall the host.
 */
export function createTextMatcher(input: { query: string; regex: boolean; matchCase: boolean }) {
  const source = input.regex ? input.query : input.query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const flags = input.matchCase ? "gu" : "giu";
  let pattern: RegExp;
  try {
    pattern = new RegExp(source, flags);
  } catch {
    throw new PatternError("invalid_pattern");
  }
  const sandbox: { texts: readonly string[]; pattern: RegExp; found: Range[][] } = {
    texts: [],
    pattern,
    found: [],
  };
  const context = createContext(sandbox);
  const script = new Script(`
    found = texts.map((text) => {
      const ranges = [];
      pattern.lastIndex = 0;
      for (let hit = pattern.exec(text); hit && ranges.length < 64; hit = pattern.exec(text)) {
        if (hit[0].length === 0) pattern.lastIndex += 1;
        else ranges.push([hit.index, hit.index + hit[0].length]);
      }
      return ranges;
    });
  `);
  return (texts: readonly string[], timeoutMs: number): Range[][] => {
    sandbox.texts = texts;
    try {
      script.runInContext(context, { timeout: Math.max(1, Math.floor(timeoutMs)) });
    } catch {
      throw new PatternError("pattern_too_slow");
    }
    return Array.from(sandbox.found, (ranges) =>
      Array.from(ranges, (range): Range => [range[0], range[1]]),
    );
  };
}
