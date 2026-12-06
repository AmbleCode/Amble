import { useCallback, useMemo } from "react";
import { useStoreWithEqualityFn } from "zustand/traditional";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { selectHiddenRunningWorkspaceChatIds } from "./hidden-running-chats";

const EMPTY_AGENTS: ReadonlyMap<string, Agent> = new Map();
const EMPTY_AGENT_IDS: ReadonlySet<string> = new Set();

type LayoutState = ReturnType<typeof useWorkspaceLayoutStore.getState>;

function collectOpenAgentIds(
  layout: LayoutState["layoutByWorkspace"][string] | undefined,
  sheets: LayoutState["sheetsByWorkspace"][string] | undefined,
): ReadonlySet<string> {
  const agentIds = new Set<string>();
  if (layout) {
    for (const tab of collectAllTabs(layout.root)) {
      if (tab.target.kind === "agent") agentIds.add(tab.target.agentId);
    }
  }
  for (const sheet of sheets ?? []) {
    if (sheet.tab.target.kind === "agent") agentIds.add(sheet.tab.target.agentId);
  }
  return agentIds.size > 0 ? agentIds : EMPTY_AGENT_IDS;
}

export interface OpenHiddenRunningChatsController {
  hiddenRunningChatCount: number;
  openAllRunningChats: () => void;
}

/**
 * Counts hidden chats that are still running in one workspace and reopens all of them. The count
 * tracks the session and layout stores so the menu item only appears when there is work to reveal;
 * the click re-reads both stores so a chat that started or was hidden since render is included.
 */
export function useOpenHiddenRunningChats(input: {
  serverId?: string;
  workspaceId?: string;
}): OpenHiddenRunningChatsController {
  const { serverId, workspaceId } = input;
  const workspaceKey = useMemo(
    () =>
      serverId && workspaceId ? buildWorkspaceTabPersistenceKey({ serverId, workspaceId }) : null,
    [serverId, workspaceId],
  );
  const hiddenAgentIds = useWorkspaceLayoutStore((state) =>
    workspaceKey
      ? (state.hiddenAgentIdsByWorkspace[workspaceKey] ?? EMPTY_AGENT_IDS)
      : EMPTY_AGENT_IDS,
  );
  const movedAgentIds = useWorkspaceLayoutStore((state) =>
    workspaceKey
      ? (state.movedAgentIdsByWorkspace[workspaceKey] ?? EMPTY_AGENT_IDS)
      : EMPTY_AGENT_IDS,
  );
  const layout = useWorkspaceLayoutStore((state) =>
    workspaceKey ? state.layoutByWorkspace[workspaceKey] : undefined,
  );
  const sheets = useWorkspaceLayoutStore((state) =>
    workspaceKey ? state.sheetsByWorkspace[workspaceKey] : undefined,
  );
  const openAgentIds = useMemo(() => collectOpenAgentIds(layout, sheets), [layout, sheets]);
  const agentsHydrated = useSessionStore((state) =>
    serverId ? (state.sessions[serverId]?.hasHydratedAgents ?? false) : false,
  );

  const hiddenRunningChatCount = useStoreWithEqualityFn(
    useSessionStore,
    (state) => {
      if (!serverId || !workspaceId) return 0;
      const agentIds = selectHiddenRunningWorkspaceChatIds({
        agents: state.sessions[serverId]?.agents ?? EMPTY_AGENTS,
        workspaceId,
        hiddenAgentIds,
        movedAgentIds,
        openAgentIds,
        agentsHydrated,
      });
      return agentIds.length;
    },
    Object.is,
  );

  const handleOpenAllRunningChats = useCallback(() => {
    if (!serverId || !workspaceId || !workspaceKey) return;
    const layoutState = useWorkspaceLayoutStore.getState();
    const session = useSessionStore.getState().sessions[serverId];
    const agentIds = selectHiddenRunningWorkspaceChatIds({
      agents: session?.agents ?? EMPTY_AGENTS,
      workspaceId,
      hiddenAgentIds: layoutState.hiddenAgentIdsByWorkspace[workspaceKey] ?? EMPTY_AGENT_IDS,
      movedAgentIds: layoutState.movedAgentIdsByWorkspace[workspaceKey] ?? EMPTY_AGENT_IDS,
      openAgentIds: collectOpenAgentIds(
        layoutState.layoutByWorkspace[workspaceKey],
        layoutState.sheetsByWorkspace[workspaceKey],
      ),
      agentsHydrated: session?.hasHydratedAgents === true,
    });
    if (agentIds.length === 0) return;
    for (const agentId of agentIds) {
      layoutState.openTab({
        workspaceKey,
        target: { kind: "agent", agentId },
        intent: "reveal",
      });
    }
    navigateToWorkspace({ serverId, workspaceId });
  }, [serverId, workspaceId, workspaceKey]);

  return useMemo(
    () => ({
      hiddenRunningChatCount,
      openAllRunningChats: handleOpenAllRunningChats,
    }),
    [handleOpenAllRunningChats, hiddenRunningChatCount],
  );
}
