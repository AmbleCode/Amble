import { useCallback, useMemo } from "react";
import type { AgentApps } from "@/features/connections/connectors";
import { filterConnectedItems, type ConnectedItem } from "./connected-model";
import type { ConnectionView } from "./model";
import type { ConnectedItems } from "./use-connected-items";

const NO_ITEMS: readonly ConnectedItem[] = [];

/** Why the Connected tab has no rows, without claiming "none" for what was not read. */
export function connectedEmptyKey(checking: boolean, unchecked: boolean): string {
  if (checking) return "serviceConnections.connected.checking";
  if (unchecked) return "serviceConnections.connected.unchecked";
  return "serviceConnections.noInstalled";
}

/** The Connected tab's count, its rows without an app card, and what is still unknown. */
export function useConnectedView(input: {
  installedApps: number;
  view: ConnectionView;
  onView: (view: ConnectionView) => void;
  query: string;
  agentApps: AgentApps;
  others?: ConnectedItems;
  accountChecking: boolean;
  accountUnchecked: boolean;
}) {
  const { view, onView, query, agentApps, others } = input;
  const items = others?.items ?? NO_ITEMS;
  const shownItems = useMemo(
    () => (view === "connected" ? filterConnectedItems(items, query) : []),
    [items, query, view],
  );
  const refreshOthers = others?.refresh;
  const selectView = useCallback(
    (next: ConnectionView) => {
      if (next === "connected") refreshOthers?.();
      onView(next);
    },
    [onView, refreshOthers],
  );
  const manage = useCallback(() => onView("all"), [onView]);
  return {
    items,
    shownItems,
    installedCount: input.installedApps + items.length,
    checking: input.accountChecking || agentApps.loading || (others?.checking ?? false),
    unchecked: input.accountUnchecked || agentApps.failed || (others?.unchecked ?? false),
    selectView,
    manage,
  };
}
