/**
 * The person's place in the sidebar list, kept as "which row was at the top" so it survives the
 * list being rebuilt in the other layout. Phone and wide rows have different heights, so a pixel
 * offset would land somewhere else.
 */

export interface SidebarScrollRow {
  id: string;
  /** The headers this row sits under, nearest first. */
  owners: readonly string[];
  /** Distance from the start of the scrolled content. */
  top: number;
  height: number;
}

export interface SidebarScrollPlace {
  id: string;
  /** How far into the row the top edge was, as a share of its height. */
  into: number;
  /** Rows to show at the top instead when `id` is folded away or filtered out, best first. */
  fallbackIds: readonly string[];
}

/** The place for a list scrolled to `offset`, or null when it rests at the top. */
export function readScrollPlace(
  rows: readonly SidebarScrollRow[],
  offset: number,
): SidebarScrollPlace | null {
  if (offset < 1) return null;
  const sorted = [...rows].sort((a, b) => a.top - b.top);
  const index = sorted.findIndex((row) => row.top + row.height > offset);
  const row = sorted[index];
  // Still looking at what sits above the first row, which is as good as the top.
  if (!row || (index === 0 && offset < row.top)) return null;
  return {
    id: row.id,
    into: row.height > 0 ? Math.max(0, (offset - row.top) / row.height) : 0,
    // Its own headers, then what came after it, then what came before.
    fallbackIds: [
      ...row.owners,
      ...sorted.slice(index + 1).map((next) => next.id),
      ...sorted
        .slice(0, index)
        .toReversed()
        .map((previous) => previous.id),
    ],
  };
}

/** Where to scroll for the saved row itself, or null when the list does not show it. */
export function offsetForPlace(
  rows: readonly SidebarScrollRow[],
  place: SidebarScrollPlace,
): number | null {
  const row = rows.find((candidate) => candidate.id === place.id);
  return row ? row.top + place.into * row.height : null;
}

/** Where to scroll when the saved row is gone. */
export function offsetForFallback(
  rows: readonly SidebarScrollRow[],
  place: SidebarScrollPlace,
): number | null {
  const tops = new Map(rows.map((row) => [row.id, row.top]));
  const id = place.fallbackIds.find((candidate) => tops.has(candidate));
  return id === undefined ? null : (tops.get(id) ?? null);
}

// Outside React: the list that wrote it is gone by the time the next one reads it.
let savedPlace: SidebarScrollPlace | null = null;

export function getSavedScrollPlace(): SidebarScrollPlace | null {
  return savedPlace;
}

export function saveScrollPlace(place: SidebarScrollPlace | null): void {
  savedPlace = place;
}
