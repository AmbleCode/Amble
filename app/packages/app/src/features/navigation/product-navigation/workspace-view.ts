import { collectAllPanes, collectAllTabs, findPaneById } from "@/stores/workspace-layout-store";
import type { WorkspaceLayout } from "@/stores/workspace-layout-store";
import type { WorkspaceTab } from "@/workspace-tabs/model";

export function isAppView(tab: WorkspaceTab): boolean {
  return (
    tab.target.kind === "native_preview" ||
    (tab.target.kind === "browser" &&
      typeof tab.state === "object" &&
      tab.state !== null &&
      !Array.isArray(tab.state) &&
      tab.state.ambleView === "studio")
  );
}

/** A saved preview choice must not resume a tab for a different service. */
export function matchesPreviewScript(tab: WorkspaceTab, scriptName?: string): boolean {
  if (!scriptName) return true;
  const state = tab.state;
  if (!state || typeof state !== "object" || Array.isArray(state)) return false;
  const remote = state.remoteStudio;
  return (
    state.serviceScriptName === scriptName ||
    (remote !== null &&
      typeof remote === "object" &&
      !Array.isArray(remote) &&
      remote.scriptName === scriptName)
  );
}

/** Select existing tabs only. Switching views never replaces their contents or creates a viewer. */
export function workspaceViewTabs(
  layout: WorkspaceLayout | undefined,
  previousAgentId?: string,
  previousAppId?: string,
) {
  const tabs = layout ? collectAllTabs(layout.root) : [];
  const focused = layout
    ? tabs.find(
        (tab) => tab.tabId === findPaneById(layout.root, layout.focusedPaneId)?.focusedTabId,
      )
    : undefined;
  const agents = tabs.filter((tab) => tab.target.kind === "agent" || tab.target.kind === "draft");
  const agent =
    agents.find((tab) => tab.tabId === focused?.tabId) ??
    agents.find((tab) => tab.tabId === previousAgentId) ??
    agents.find(
      (tab) =>
        layout && collectAllPanes(layout.root).some((pane) => pane.focusedTabId === tab.tabId),
    ) ??
    agents[0];
  const app =
    tabs.find((tab) => tab.tabId === focused?.tabId && isAppView(tab)) ??
    tabs.find((tab) => tab.tabId === previousAppId && isAppView(tab)) ??
    tabs.find(isAppView);
  let selected: "app" | "agent" | null = null;
  if (focused && isAppView(focused)) selected = "app";
  else if (focused && ["agent", "draft", "new_tab"].includes(focused.target.kind))
    selected = "agent";
  return { agent, app, selected };
}
