import { useCallback, useRef } from "react";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { usePaneContext } from "@/panels/pane-context";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";

/** Merge against the live tab: simultaneous sides and late starts must retain each other's state. */
export function usePreviewTabStateWriter() {
  const pane = usePaneContext();
  const latest = useRef(pane);
  latest.current = pane;
  return useCallback((update: (state: JsonValue | undefined) => JsonValue) => {
    const current = latest.current;
    const key = buildWorkspaceTabPersistenceKey(current.workspace);
    const layout = key ? useWorkspaceLayoutStore.getState().layoutByWorkspace[key] : undefined;
    const tab =
      layout && collectAllTabs(layout.root).find((entry) => entry.tabId === current.tabId);
    const previous = tab ? tab.state : current.state;
    const next = update(previous);
    if (next !== previous) current.setCurrentTabState(next);
  }, []);
}
