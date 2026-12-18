import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import type { WorkspaceTab } from "./model";

/**
 * Takes a tab that is moving to another window out of this one. Moving is not closing: the chat is
 * not archived, the terminal keeps running and the draft keeps its text, so this only edits layout.
 */
export function removeMovedTab(workspaceKey: string, tab: WorkspaceTab): void {
  const layout = useWorkspaceLayoutStore.getState();
  if (tab.target.kind === "agent") {
    layout.unpinAgent(workspaceKey, tab.target.agentId);
    layout.hideAgent(workspaceKey, tab.target.agentId, { source: "move" });
  }
  layout.closeTab(workspaceKey, tab.tabId);
}
