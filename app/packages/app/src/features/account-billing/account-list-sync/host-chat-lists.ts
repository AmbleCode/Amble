import {
  collectAllTabs,
  useWorkspaceLayoutStore,
  type ChatVisibilityIntent,
} from "@/stores/workspace-layout-store";
import { isCreateFlowAwaitingDraftHandoff, useCreateFlowStore } from "@/stores/create-flow-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { isDetachedPanelWindow } from "@/workspace-tabs/window-mode";

export function applyHostChatVisibility({
  workspaceKey,
  agentId,
  visible,
}: ChatVisibilityIntent): void {
  const state = useWorkspaceLayoutStore.getState();
  // Moving a view is a local placement choice, not a shared close.
  if (visible && state.movedAgentIdsByWorkspace[workspaceKey]?.has(agentId)) return;
  const layout = state.layoutByWorkspace[workspaceKey];
  const workspaceTabs = layout ? collectAllTabs(layout.root) : [];
  const tabs = workspaceTabs.filter(
    (tab) => tab.target.kind === "agent" && tab.target.agentId === agentId,
  );
  const hidden = state.hiddenAgentIdsByWorkspace[workspaceKey]?.has(agentId) === true;
  if (visible) {
    if (hidden) state.unhideAgent(workspaceKey, agentId);
    // A local Send owns its draft slot before the host publishes the new agent.
    // Wait for that slot's retarget instead of adding a second canonical tab.
    const pendingByDraftId = useCreateFlowStore.getState().pendingByDraftId;
    const awaitingHandoff = workspaceTabs.some((tab) => {
      if (tab.target.kind !== "draft") return false;
      const pending = pendingByDraftId[tab.target.draftId];
      return Boolean(
        pending &&
        // The draft tab already sits in this workspace, and a draft composed here records no
        // workspace of its own, so without one only the host has to match.
        (pending.workspaceId
          ? buildWorkspaceTabPersistenceKey({
              serverId: pending.serverId,
              workspaceId: pending.workspaceId,
            }) === workspaceKey
          : workspaceKey.startsWith(`${pending.serverId}:`)) &&
        isCreateFlowAwaitingDraftHandoff({
          pending,
          serverId: pending.serverId,
          draftId: tab.target.draftId,
        }) &&
        (!pending.agentId || pending.agentId === agentId),
      );
    });
    // A detached window shows only what was moved into it; the host list opens chats elsewhere.
    if (!tabs.length && !awaitingHandoff && !isDetachedPanelWindow())
      state.openTab({ workspaceKey, target: { kind: "agent", agentId }, intent: "background" });
  } else {
    // Hide before removal so directory reconciliation cannot immediately reopen it.
    if (!hidden || state.movedAgentIdsByWorkspace[workspaceKey]?.has(agentId))
      state.hideAgent(workspaceKey, agentId);
    for (const tab of tabs) state.closeTab(workspaceKey, tab.tabId);
  }
}
