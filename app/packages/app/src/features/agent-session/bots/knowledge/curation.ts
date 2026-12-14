// What the person can narrow a Bot's memories to. A memory carries no topic, so there are no topic
// categories: the only thing to sort by is who wrote it, which the computer records.

export const MEMORY_VIEWS = ["all", "pinned", "written", "learned", "archived"] as const;
export type MemoryView = (typeof MEMORY_VIEWS)[number];

export interface CuratedMemory {
  /** Written by the person; otherwise the Bot proposed it and the person approved it. */
  written: boolean;
  pinned: boolean;
  archived: boolean;
}

function inView(memory: CuratedMemory, view: MemoryView): boolean {
  if (view === "archived") return memory.archived;
  if (memory.archived) return false;
  if (view === "pinned") return memory.pinned;
  if (view === "written") return memory.written;
  if (view === "learned") return !memory.written;
  return true;
}

/** The memories in one view, pinned first, and how many each view holds. */
export function curateMemories<T>(
  rows: readonly T[],
  describe: (row: T) => CuratedMemory,
  view: MemoryView,
): { shown: T[]; counts: Record<MemoryView, number> } {
  const described = rows.map((row) => ({ row, is: describe(row) }));
  const counts = Object.fromEntries(
    MEMORY_VIEWS.map((name) => [name, described.filter((entry) => inView(entry.is, name)).length]),
  ) as Record<MemoryView, number>;
  const shown = described
    .filter((entry) => inView(entry.is, view))
    .sort((a, b) => Number(b.is.pinned) - Number(a.is.pinned))
    .map((entry) => entry.row);
  return { shown, counts };
}
