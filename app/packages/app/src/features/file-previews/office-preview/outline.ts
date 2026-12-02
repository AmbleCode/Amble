import type { ReaderOutlineItem } from "@/features/file-previews/reader-chrome";
import type { OfficeBlock, OfficeDocument } from "./model";

/** Blocks shown per part. A part is an arbitrary display bound, not a document section. */
export const PART_SIZE = 100;

export const partCount = (blockCount: number) => Math.max(1, Math.ceil(blockCount / PART_SIZE));
export const partOfBlock = (blockIndex: number) => Math.floor(blockIndex / PART_SIZE);

const collapse = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

/** Document headings as an outline. `id` is `h<blockIndex>`; level is 0-based indentation. */
export function documentOutline(blocks: readonly OfficeBlock[]): ReaderOutlineItem[] {
  const items: ReaderOutlineItem[] = [];
  blocks.forEach((block, index) => {
    if (block.kind !== "heading") return;
    const label = collapse(block.text, 120);
    if (!label) return;
    items.push({ id: `h${index}`, label, level: Math.min(5, Math.max(0, (block.level ?? 1) - 1)) });
  });
  return items;
}

export function blockIndexOfHeading(id: string): number | null {
  const match = /^h(\d+)$/.exec(id);
  return match ? Number(match[1]) : null;
}

/** First readable text of a block, used as a slide title or hint. */
function blockText(block: OfficeBlock): string {
  if (block.kind !== "table") return block.text;
  return block.rows.flat().find((cell) => cell.trim()) ?? "";
}

/**
 * One entry per slide or saved section: the first heading (else the first text) as label and
 * the next text as a quiet hint. The synthetic "Slide 1" page title is only the last fallback.
 */
export function slideOutline(
  pages: OfficeDocument["pages"],
  fallbackNoun: string,
): ReaderOutlineItem[] {
  return pages.map((page, index) => {
    const heading = page.blocks.find((block) => block.kind === "heading" && block.text.trim());
    const first = heading ?? page.blocks.find((block) => blockText(block).trim());
    const fallback = `${fallbackNoun} ${index + 1}`;
    const label = first ? collapse(blockText(first), 80) : fallback;
    const hintSource = page.blocks.find((block) => block !== first && blockText(block).trim());
    return {
      id: String(index),
      label: label || fallback,
      hint: hintSource ? collapse(blockText(hintSource), 80) : undefined,
    };
  });
}

/** A slide's own heading is already in its content, so a title is only needed without one. */
export function slideNeedsFallbackTitle(blocks: readonly OfficeBlock[]): boolean {
  return !blocks.some((block) => block.kind === "heading" && block.text.trim());
}
