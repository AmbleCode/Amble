import { useCallback, useMemo, useState } from "react";
import { useAppSettings } from "@/hooks/use-settings";
import { applyIconOrder, mergeIconOrder, moveIcon } from "@/sidebar-nav/icon-order";
import type { SidebarIconEntry } from "./entry";

/**
 * The row's icons in the person's saved order, which of them they keep behind More, the ways to
 * change both, and the sheet for it.
 */
export function useOrderedEntries(entries: readonly SidebarIconEntry[]) {
  const { settings, updateSettings } = useAppSettings();
  const saved = settings.sidebarIconOrder;
  const ordered = useMemo(() => {
    const byKey = new Map(entries.map((entry) => [entry.key, entry]));
    return applyIconOrder(
      entries.map((entry) => entry.key),
      saved,
    ).flatMap((key) => byKey.get(key) ?? []);
  }, [entries, saved]);
  const move = useCallback(
    (key: string, overKey: string) => {
      const shown = moveIcon(
        ordered.map((entry) => entry.key),
        key,
        overKey,
      );
      void updateSettings((current) => ({
        sidebarIconOrder: mergeIconOrder(current.sidebarIconOrder, shown),
      }));
    },
    [ordered, updateSettings],
  );
  const savedInMore = settings.sidebarIconsInMore;
  const inMore = useMemo(() => new Set(savedInMore), [savedInMore]);
  const showOnBar = useCallback(
    (key: string, shown: boolean) => {
      void updateSettings((current) => {
        const rest = current.sidebarIconsInMore.filter((entry) => entry !== key);
        return { sidebarIconsInMore: shown ? rest : [...rest, key] };
      });
    },
    [updateSettings],
  );
  const [reordering, setReordering] = useState(false);
  const startReordering = useCallback(() => setReordering(true), []);
  const stopReordering = useCallback(() => setReordering(false), []);
  return { ordered, move, inMore, showOnBar, reordering, startReordering, stopReordering };
}
