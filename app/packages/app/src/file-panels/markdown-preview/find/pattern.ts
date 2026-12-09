/** Turns what the person typed into a case-insensitive pattern; whitespace runs match any whitespace. */
export function buildFindPattern(query: string): RegExp | null {
  const parts = query.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  const source = parts.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  return new RegExp(source, "giu");
}

export interface TextSlice {
  length: number;
}

export interface MatchSpan {
  /** Index of the slice the match starts in, and the offset inside it. */
  startSlice: number;
  startOffset: number;
  endSlice: number;
  endOffset: number;
}

/**
 * Finds matches in the joined text of consecutive slices (the text nodes of one block) and maps each
 * match back to slice positions, so a match can span inline markup such as bold or code.
 */
export function findSpans(texts: readonly string[], pattern: RegExp): MatchSpan[] {
  const bounds: Array<{ start: number; end: number }> = [];
  let joined = "";
  for (const text of texts) {
    bounds.push({ start: joined.length, end: joined.length + text.length });
    joined += text;
  }
  const spans: MatchSpan[] = [];
  for (const match of joined.matchAll(pattern)) {
    if (match[0].length === 0) continue;
    const startSlice = bounds.findIndex((b) => b.start <= match.index && b.end > match.index);
    const endAt = match.index + match[0].length;
    const endSlice = bounds.findIndex((b) => b.start < endAt && b.end >= endAt);
    if (startSlice < 0 || endSlice < 0) continue;
    spans.push({
      startSlice,
      startOffset: match.index - bounds[startSlice].start,
      endSlice,
      endOffset: endAt - bounds[endSlice].start,
    });
  }
  return spans;
}
