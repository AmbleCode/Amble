import { Platform } from "react-native";
import {
  collectAllPanes,
  DEFAULT_PANE_ID,
  findPaneById,
  findPaneContainingTab,
  useWorkspaceLayoutStore,
  type SplitNode,
} from "@/stores/workspace-layout-store";
import type { WorkspaceTab } from "@/workspace-tabs/model";
import { isStudioTab } from "./presentation";

/**
 * Keep startup output in the preview's tab row while the preview stays selected.
 */
export function revealPreviewTerminal(input: {
  workspaceKey: string | null;
  terminalId: string;
  isCompact: boolean;
}) {
  if (Platform.OS !== "web" || input.isCompact || !input.workspaceKey) return;
  const { workspaceKey, terminalId } = input;
  const store = useWorkspaceLayoutStore.getState();
  const layout = store.layoutByWorkspace[workspaceKey];
  const focusedPaneId = layout?.focusedPaneId;
  const sidePaneId = store.sidePaneIdByWorkspace[workspaceKey];
  const explorerPaneId = store.explorerSidebarPaneIdByWorkspace[workspaceKey];
  const paneId = findPreviewPaneId(workspaceKey, layout?.root, sidePaneId, explorerPaneId);
  const current = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
  const selectedTabId = findPaneById(current.root, paneId)?.focusedTabId;
  const tabId = store.openTab({
    workspaceKey,
    target: { kind: "terminal", terminalId },
    intent: "background",
    placement: { mode: "pane", paneId },
  });
  if (tabId) {
    const latest = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
    if (findPaneContainingTab(latest.root, tabId)?.id !== paneId)
      store.moveTabToPane(workspaceKey, tabId, paneId);
    if (selectedTabId) store.selectTabInPane(workspaceKey, paneId, selectedTabId);
  }
  if (focusedPaneId) store.focusPane(workspaceKey, focusedPaneId);
}

/** The pane that holds the preview, or the first ordinary pane before it opens. */
function findPreviewPaneId(
  workspaceKey: string,
  root: SplitNode | undefined,
  sidePaneId: string | null,
  explorerPaneId: string | null,
): string {
  const panes = root ? collectAllPanes(root) : [];
  const tabs = tabsForPaneIds(workspaceKey, panes);
  const studioPane = panes.find(
    (pane) =>
      pane.id !== sidePaneId &&
      pane.id !== explorerPaneId &&
      pane.tabIds.some((tabId) => {
        const tab = tabs.get(tabId);
        return tab ? isStudioTab(tab) : false;
      }),
  );
  const ordinaryPane = panes.find((pane) => pane.id !== sidePaneId && pane.id !== explorerPaneId);
  return studioPane?.id ?? ordinaryPane?.id ?? DEFAULT_PANE_ID;
}

function tabsForPaneIds(
  workspaceKey: string,
  panes: ReturnType<typeof collectAllPanes>,
): Map<string, WorkspaceTab> {
  const paneIds = new Set(panes.flatMap((pane) => pane.tabIds));
  const tabs = useWorkspaceLayoutStore.getState().getWorkspaceTabs(workspaceKey);
  return new Map(
    tabs.filter((tab) => paneIds.has(tab.tabId)).map((tab) => [tab.tabId, tab] as const),
  );
}
