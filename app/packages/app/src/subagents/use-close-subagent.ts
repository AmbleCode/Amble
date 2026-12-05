import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { getOpenAgentTabLabel } from "@getpaseo/protocol/agent-labels";
import { useToast } from "@/contexts/toast-context";
import { useSessionStore } from "@/stores/session-store";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey, type WorkspaceTabTarget } from "@/workspace-tabs/model";
import { workspaceTabTargetsEqual } from "@/workspace-tabs/identity";
import { getOrCreateClientId } from "@/utils/client-id";
import { toErrorMessage } from "@/utils/error-messages";
import type { SubagentRow } from "./select";
import { requestCloseSubagent, type CloseSubagentSnapshot } from "./close-subagent";

/**
 * `serverId` is the chat's own computer; a managed child on another computer is closed against
 * that computer's session and layout key instead.
 */
export function useCloseSubagent({
  serverId: chatServerId,
  workspaceId,
}: {
  serverId: string;
  workspaceId?: string;
}) {
  useSessionStore((state) => state.sessions);
  useWorkspaceLayoutStore((state) => state.layoutByWorkspace);
  const toast = useToast();
  const { t } = useTranslation();
  const read = useCallback(
    (row: SubagentRow): CloseSubagentSnapshot | null => {
      const serverId = row.kind === "paseo" ? row.address.serverId : chatServerId;
      const session = useSessionStore.getState().sessions[serverId];
      const managedId = row.kind === "provider" ? row.parentAgentId : row.id;
      const agent = session?.agents.get(managedId) ?? session?.agentDetails?.get(managedId);
      const resolvedWorkspaceId =
        agent?.workspaceId ?? (serverId === chatServerId ? workspaceId : undefined);
      if (!resolvedWorkspaceId) return null;
      const workspaceKey = buildWorkspaceTabPersistenceKey({
        serverId,
        workspaceId: resolvedWorkspaceId,
      });
      if (!workspaceKey) return null;
      const target: WorkspaceTabTarget =
        row.kind === "provider"
          ? { kind: "provider_subagent", parentAgentId: row.parentAgentId, subagentId: row.id }
          : { kind: "agent", agentId: row.id };
      const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
      const tabIds = layout
        ? collectAllTabs(layout.root)
            .filter((tab) => workspaceTabTargetsEqual(tab.target, target))
            .map((tab) => tab.tabId)
        : [];
      return {
        workspaceKey,
        target,
        tabIds,
        client: session?.client,
        releaseOpenTabLabel: row.kind === "paseo" && Boolean(agent?.parentAgentId),
      };
    },
    [chatServerId, workspaceId],
  );
  const isOpen = useCallback((row: SubagentRow) => Boolean(read(row)?.tabIds.length), [read]);
  const close = useCallback(
    (row: SubagentRow) => {
      void requestCloseSubagent({
        read: () => read(row),
        releaseOpenTabLabel: async (snapshot) => {
          const session =
            useSessionStore.getState().sessions[
              row.kind === "paseo" ? row.address.serverId : chatServerId
            ];
          if (!session?.client) throw new Error(t("common.errors.daemonClientUnavailable"));
          if (session.client !== snapshot.client || snapshot.target.kind !== "agent") return;
          const clientId = await getOrCreateClientId();
          if (read(row)?.client !== session.client) return;
          await session.client.updateAgent(snapshot.target.agentId, {
            labels: { [getOpenAgentTabLabel(clientId)]: "false" },
          });
        },
        closeTabs: (snapshot) => {
          const store = useWorkspaceLayoutStore.getState();
          if (snapshot.target.kind === "agent") {
            store.unpinAgent(snapshot.workspaceKey, snapshot.target.agentId);
            store.hideAgent(snapshot.workspaceKey, snapshot.target.agentId);
          }
          for (const tabId of snapshot.tabIds) store.closeTab(snapshot.workspaceKey, tabId);
        },
        reportError: (error) => toast.error(toErrorMessage(error)),
      });
    },
    [read, chatServerId, toast, t],
  );
  return { isOpen, close };
}
