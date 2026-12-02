// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useMemo } from "react";
import type { StreamItem } from "@/types/stream";
import type { StreamHistoryRowRevision } from "./strategy";

interface HistoryRowDisplayVariants {
  regular?: StreamItem;
  compact?: StreamItem;
  regularExpanded?: StreamItem;
  compactExpanded?: StreamItem;
}

const historyRowDisplayVariants = new WeakMap<StreamItem, HistoryRowDisplayVariants>();

function getHistoryRowDisplayVariant(
  item: StreamItem,
  compact: boolean,
  expanded: boolean,
): StreamItem {
  let variants = historyRowDisplayVariants.get(item);
  if (!variants) {
    variants = {};
    historyRowDisplayVariants.set(item, variants);
  }
  let key: keyof HistoryRowDisplayVariants = compact ? "compact" : "regular";
  if (expanded) key = compact ? "compactExpanded" : "regularExpanded";
  const variant = variants[key] ?? (variants[key] = { ...item });
  return variant;
}

// Item identity is the render signal for history rows: the row boundary in view.tsx bails out
// until its item changes. Every viewport runs its history through this hook so a history host
// whose tool-call group keeps updating from the live head, a group whose expanded state changed,
// or a breakpoint change reaches the row as a fresh identity. Unchanged rows keep their identity,
// which is what limits a live update to the rows it touched.
export function useRevisedHistoryRows(
  items: StreamItem[],
  revision: StreamHistoryRowRevision | undefined,
): StreamItem[] {
  const globalDisplayState = revision?.globalDisplayState ?? false;
  const displayStateById = revision?.displayStateById;
  const contentById = revision?.contentById;
  // Promotion replaces the history array while preserving its existing source rows.
  // Cache both display flags per source so unchanged expanded cards keep their memo
  // identity when another paragraph is promoted or another group is toggled.
  const displayStateRevisedRows = useMemo(
    () =>
      items.map((item) =>
        getHistoryRowDisplayVariant(
          item,
          globalDisplayState,
          displayStateById?.has(item.id) ?? false,
        ),
      ),
    [items, globalDisplayState, displayStateById],
  );
  return useMemo(
    () => displayStateRevisedRows.map((item) => (contentById?.has(item.id) ? { ...item } : item)),
    [displayStateRevisedRows, contentById],
  );
}
