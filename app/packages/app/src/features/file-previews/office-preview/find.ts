import type { FindMatch, FindSource, MarkRange } from "@/features/file-previews/reader-chrome";
import type { OfficeBlock, OfficeDocument } from "./model";

/** One searchable unit: a text block or one table cell, with where it lives. */
export interface OfficeFindItem {
  id: string;
  page: number;
  block: number;
  /** Table cell position, when the item is a cell. */
  cell?: { row: number; column: number };
  text: string;
}

function blockItems(page: number, blockIndex: number, block: OfficeBlock): OfficeFindItem[] {
  if (block.kind !== "table")
    return block.text
      ? [{ id: `${page}:${blockIndex}`, page, block: blockIndex, text: block.text }]
      : [];
  const items: OfficeFindItem[] = [];
  block.rows.forEach((row, rowIndex) =>
    row.forEach((text, column) => {
      if (text)
        items.push({
          id: `${page}:${blockIndex}:${rowIndex}:${column}`,
          page,
          block: blockIndex,
          cell: { row: rowIndex, column },
          text,
        });
    }),
  );
  return items;
}

/** Every searchable text in reading order across all slides or the whole document. */
export function officeFindItems(pages: OfficeDocument["pages"]): OfficeFindItem[] {
  return pages.flatMap((page, pageIndex) =>
    page.blocks.flatMap((block, blockIndex) => blockItems(pageIndex, blockIndex, block)),
  );
}

export function officeFindSource(items: readonly OfficeFindItem[]): FindSource {
  return { count: items.length, id: (i) => items[i].id, read: (i) => items[i].text };
}

/** Plain text of one page, for copy. Tables are tab-separated rows. */
export function pageText(blocks: readonly OfficeBlock[]): string {
  return blocks
    .map((block) => {
      if (block.kind === "table") return block.rows.map((row) => row.join("\t")).join("\n");
      return `${block.kind === "list-item" ? "• " : ""}${block.text}`;
    })
    .join("\n\n");
}

/** Rows as tab-separated text. Tabs and line breaks inside a cell become spaces. */
export function tableToTsv(rows: readonly (readonly string[])[]): string {
  return rows
    .map((row) => row.map((cell) => cell.replace(/[\t\r\n]+/g, " ")).join("\t"))
    .join("\n");
}

export interface PageMarks {
  /** Marks for text blocks, by block index. */
  blocks: Map<number, MarkRange[]>;
  /** Marks for table cells: block index, then "row:column". */
  cells: Map<number, Map<string, MarkRange[]>>;
}

/** Find marks that fall on one page (slide), with the selected match flagged as current. */
export function marksForPage(
  matches: readonly FindMatch[],
  items: readonly OfficeFindItem[],
  page: number,
  currentOrdinal: number,
): PageMarks {
  const marks: PageMarks = { blocks: new Map(), cells: new Map() };
  for (const match of matches) {
    const item = items[match.itemIndex];
    if (!item || item.page !== page) continue;
    const range: MarkRange = {
      start: match.start,
      end: match.end,
      current: match.ordinal === currentOrdinal,
    };
    if (!item.cell) {
      const list = marks.blocks.get(item.block) ?? [];
      list.push(range);
      marks.blocks.set(item.block, list);
      continue;
    }
    const cells = marks.cells.get(item.block) ?? new Map<string, MarkRange[]>();
    const key = `${item.cell.row}:${item.cell.column}`;
    cells.set(key, [...(cells.get(key) ?? []), range]);
    marks.cells.set(item.block, cells);
  }
  return marks;
}
