import { useEffect, useMemo } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { useSessionStore } from "@/stores/session-store";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { normalizeAgentSnapshot } from "@/utils/agent-snapshots";
import { applyLegacyDaemonWorkspaceOwnership } from "@/workspace/legacy-daemon-workspaces";
import { pendingPinnedAgentIds, restorePinnedAgent } from "./pinned-agent-restoration";

const EMPTY_IDS = new Set<string>();

export function usePinnedAgentRestoration(input: {
  serverId: string;
  workspaceId: string;
  workspaceKey: string | null;
  client: DaemonClient | null;
  connected: boolean;
  enabled: boolean;
  knownAgentIds: ReadonlySet<string>;
}): ReadonlySet<string> {
  const { serverId, workspaceId, workspaceKey, client, connected, enabled, knownAgentIds } = input;
  const pinnedAgentIds = useWorkspaceLayoutStore((state) =>
    workspaceKey ? (state.pinnedAgentIdsByWorkspace[workspaceKey] ?? EMPTY_IDS) : EMPTY_IDS,
  );
  const pending = useMemo(
    () => pendingPinnedAgentIds({ pinnedAgentIds, knownAgentIds }),
    [pinnedAgentIds, knownAgentIds],
  );
  useEffect(() => {
    if (!enabled || !connected || !client || !workspaceKey || !pending.size) return;
    let disposed = false;
    for (const agentId of pending) {
      const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
      const originalTabIds = new Set(
        (layout ? collectAllTabs(layout.root) : [])
          .filter((tab) => tab.target.kind === "agent" && tab.target.agentId === agentId)
          .map((tab) => tab.tabId),
      );
      const isCurrent = () => {
        const state = useWorkspaceLayoutStore.getState();
        const currentLayout = state.layoutByWorkspace[workspaceKey];
        const session = useSessionStore.getState().sessions[serverId];
        return (
          !disposed &&
          session?.client === client &&
          !session.agents.has(agentId) &&
          !session.agentDetails.has(agentId) &&
          state.pinnedAgentIdsByWorkspace[workspaceKey]?.has(agentId) === true &&
          Boolean(
            currentLayout &&
            collectAllTabs(currentLayout.root).some(
              (tab) =>
                originalTabIds.has(tab.tabId) &&
                tab.target.kind === "agent" &&
                tab.target.agentId === agentId,
            ),
          )
        );
      };
      void restorePinnedAgent({
        agentId,
        workspaceId,
        isCurrent,
        fetch: async () => {
          const result = await client.fetchAgent({ agentId });
          if (!result) return null;
          return applyLegacyDaemonWorkspaceOwnership({
            serverId,
            agent: {
              ...normalizeAgentSnapshot(result.agent, serverId),
              projectPlacement: result.project,
            },
          });
        },
        accept: (agent) =>
          useSessionStore.getState().setAgentDetails(serverId, (previous) => {
            const next = new Map(previous);
            next.set(agentId, agent);
            return next;
          }),
        reject: () => {
          const store = useWorkspaceLayoutStore.getState();
          store.unpinAgent(workspaceKey, agentId);
          for (const tabId of originalTabIds) store.closeTab(workspaceKey, tabId);
        },
      });
    }
    return () => {
      disposed = true;
    };
  }, [serverId, workspaceId, workspaceKey, client, connected, enabled, pending]);
  return pending;
}
