import type { FindSource, FindMatch, MarkRange } from "@/features/file-previews/reader-chrome";
import type { EbookChapter, EbookBlock } from "./model";

/** Lazily reads only chapters requested by a user-initiated bounded shared scan. */
export function chapterSearchSource(chapters: readonly EbookChapter[]): FindSource {
  return {
    count: chapters.length,
    id: (index) => chapters[index].id,
    read: async (index) => (await chapters[index].read()).map((block) => block.text).join("\n"),
  };
}

/** Map whole-chapter offsets to original blocks; inserted separators are never displayed as marks. */
export function chapterMarks(
  blocks: readonly EbookBlock[],
  matches: readonly FindMatch[],
  chapterId: string,
  current: number,
): MarkRange[][] {
  let offset = 0;
  return blocks.map((block) => {
    const start = offset;
    offset += block.text.length + 1;
    return matches
      .filter(
        (match) =>
          match.itemId === chapterId &&
          match.end > start &&
          match.start < start + block.text.length,
      )
      .map((match) => ({
        start: Math.max(0, match.start - start),
        end: Math.min(block.text.length, match.end - start),
        current: match.ordinal === current,
      }));
  });
}
