export interface MarkRange {
  start: number;
  /** Exclusive end offset in the original text. */
  end: number;
  /** The selected match inside the document (draws stronger than the others). */
  current?: boolean;
}

export interface MarkedSegment {
  /** Offset into the source text; unique per segment. */
  start: number;
  text: string;
  marked: boolean;
  current: boolean;
}

/**
 * Splits text into runs for in-text find marks. Ranges are clamped, sorted and de-overlapped
 * rather than trusted; an out-of-range mark never slices text into gibberish.
 */
export function markedSegments(text: string, ranges: readonly MarkRange[]): MarkedSegment[] {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const segments: MarkedSegment[] = [];
  let cursor = 0;
  for (const range of sorted) {
    const start = Math.max(range.start, cursor);
    const end = Math.min(range.end, text.length);
    if (end <= start) continue;
    if (start > cursor)
      segments.push({
        start: cursor,
        text: text.slice(cursor, start),
        marked: false,
        current: false,
      });
    segments.push({
      start,
      text: text.slice(start, end),
      marked: true,
      current: Boolean(range.current),
    });
    cursor = end;
  }
  if (cursor < text.length)
    segments.push({ start: cursor, text: text.slice(cursor), marked: false, current: false });
  return segments;
}
