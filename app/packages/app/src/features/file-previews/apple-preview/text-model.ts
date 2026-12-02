import type { FindSource, FindMatch, MarkRange } from "@/features/file-previews/reader-chrome";

export interface AppleTextBlock {
  index: number;
  text: string;
}
/** Exact duplicates only, explicitly opt-in. The original parsed array is never altered. */
export function appleTextBlocks(
  paragraphs: readonly string[],
  hideDuplicates: boolean,
): AppleTextBlock[] {
  const seen = new Set<string>();
  const blocks: AppleTextBlock[] = [];
  paragraphs.forEach((text, index) => {
    if (hideDuplicates && seen.has(text)) return;
    if (hideDuplicates) seen.add(text);
    blocks.push({ index, text });
  });
  return blocks;
}
export function appleFindSource(blocks: readonly AppleTextBlock[]): FindSource {
  return { count: blocks.length, id: (i) => String(blocks[i].index), read: (i) => blocks[i].text };
}
export function appleMarks(
  matches: readonly FindMatch[],
  current: number,
): Map<string, MarkRange[]> {
  const marks = new Map<string, MarkRange[]>();
  for (const match of matches) {
    const list = marks.get(match.itemId) ?? [];
    list.push({ start: match.start, end: match.end, current: match.ordinal === current });
    marks.set(match.itemId, list);
  }
  return marks;
}
