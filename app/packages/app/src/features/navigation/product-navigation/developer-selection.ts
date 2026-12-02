import type { ActiveWorkspaceSelection } from "@/stores/last-workspace-selection";
import type { WorkspaceTab, WorkspaceTabTarget } from "@/workspace-tabs/model";

export function selectDeveloperWorkspace(
  serverId: string | null,
  remembered: ActiveWorkspaceSelection | null,
  workspaces: readonly ActiveWorkspaceSelection[],
): ActiveWorkspaceSelection | null {
  if (!serverId) return null;
  return selectDeveloperWorkspaceFromHosts([serverId], remembered, workspaces);
}

/**
 * Multi-host variant: the remembered workspace wins when its host is still
 * selected, otherwise the first workspace on any selected host wins. A
 * remembered workspace on an unselected host never redirects to another host.
 */
export function selectDeveloperWorkspaceFromHosts(
  serverIds: readonly string[],
  remembered: ActiveWorkspaceSelection | null,
  workspaces: readonly ActiveWorkspaceSelection[],
): ActiveWorkspaceSelection | null {
  if (serverIds.length === 0) return null;
  const allowed = new Set(serverIds);
  const available = workspaces.filter((workspace) => allowed.has(workspace.serverId));
  if (remembered && allowed.has(remembered.serverId)) {
    return (
      available.find(
        (workspace) =>
          workspace.serverId === remembered.serverId &&
          workspace.workspaceId === remembered.workspaceId,
      ) ?? null
    );
  }
  return available[0] ?? null;
}

export function selectDeveloperAgent(
  tabs: readonly WorkspaceTab[],
  focusedTabId?: string | null,
): WorkspaceTabTarget {
  const agents = tabs.filter((tab) => tab.target.kind === "agent" || tab.target.kind === "draft");
  return (
    (agents.find((tab) => tab.tabId === focusedTabId) ?? agents[0])?.target ?? {
      kind: "draft",
      draftId: "new",
    }
  );
}
