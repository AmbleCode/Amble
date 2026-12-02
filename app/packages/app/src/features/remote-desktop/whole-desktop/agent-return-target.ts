import type { ActiveWorkspaceSelection } from "@/stores/last-workspace-selection";
import {
  collectAllPanes,
  collectAllTabs,
  findPaneById,
  type WorkspaceLayout,
} from "@/stores/workspace-layout-actions";

export interface DesktopAgentReturnTarget extends ActiveWorkspaceSelection {
  tabId: string;
}

/** Capture an existing tab only; a desktop never creates a conversation. */
export function captureDesktopAgentReturnTarget(
  serverId: string,
  selection: ActiveWorkspaceSelection | null,
  layout: WorkspaceLayout | undefined,
  authorized: boolean,
): DesktopAgentReturnTarget | null {
  if (!authorized || selection?.serverId !== serverId || !layout) return null;
  const agents = collectAllTabs(layout.root).filter(
    (tab) => tab.target.kind === "agent" || tab.target.kind === "draft",
  );
  const focusedId = findPaneById(layout.root, layout.focusedPaneId)?.focusedTabId;
  const tab =
    agents.find((entry) => entry.tabId === focusedId) ??
    agents.find((entry) =>
      collectAllPanes(layout.root).some((pane) => pane.focusedTabId === entry.tabId),
    ) ??
    agents[0];
  return tab ? { ...selection, tabId: tab.tabId } : null;
}

export function desktopAgentReturnTargetAvailable(
  serverId: string,
  target: DesktopAgentReturnTarget | null,
  layout: WorkspaceLayout | undefined,
  authorized: boolean,
): boolean {
  return Boolean(
    authorized &&
    target?.serverId === serverId &&
    layout &&
    collectAllTabs(layout.root).some(
      (tab) =>
        tab.tabId === target.tabId && (tab.target.kind === "agent" || tab.target.kind === "draft"),
    ),
  );
}
