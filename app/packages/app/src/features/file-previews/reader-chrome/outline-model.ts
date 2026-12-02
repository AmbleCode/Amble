import { findInText } from "./find-model";

export interface ReaderOutlineItem {
  id: string;
  label: string;
  /** Indent depth, 0-based. */
  level?: number;
  /** Quiet second line, such as a slide's first body line. */
  hint?: string;
}

export interface FilteredOutlineItem {
  item: ReaderOutlineItem;
  /** Original-label ranges for the query, as `{start,length}` marks. */
  marks: { start: number; length: number }[];
}

/** Keep items whose label matches `query` (folded). An empty query keeps all items. */
export function filterOutline(
  items: readonly ReaderOutlineItem[],
  query: string,
): FilteredOutlineItem[] {
  if (!query.trim()) return items.map((item) => ({ item, marks: [] }));
  const result: FilteredOutlineItem[] = [];
  for (const item of items) {
    const ranges = findInText(item.label, query, 8);
    if (ranges.length)
      result.push({
        item,
        marks: ranges.map((range) => ({ start: range.start, length: range.end - range.start })),
      });
  }
  return result;
}

/** Index of the selected item in a filtered list, or -1. */
export function outlineSelectedIndex(
  rows: readonly FilteredOutlineItem[],
  selectedId: string | undefined,
): number {
  return selectedId === undefined ? -1 : rows.findIndex((row) => row.item.id === selectedId);
}
