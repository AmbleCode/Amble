import { useCallback, useRef } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { RetainedPanel, useRetainedPanelActive } from "@/components/retained-panel";
import { useIsCompactFormFactor } from "@/constants/layout";
import { attachAgentNote } from "@/features/app-development/app-preview";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { createVerificationAuthority } from "@/features/verification/verification-runs/authority/index";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { normalizeWorkspacePath } from "@/utils/workspace-identity";
import {
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
  getHostRuntimeStore,
  isHostRuntimeConnected,
} from "@/runtime/host-runtime";
import { DependencyAlertsPanel } from "./panel";

function eligibleAgent(agent: Agent | undefined, workspaceId: string, cwd: string) {
  return (
    !!agent &&
    !agent.archivedAt &&
    // Agents keep the host's Windows backslashes; workspace directories are normalized.
    normalizeWorkspacePath(agent.cwd) === normalizeWorkspacePath(cwd) &&
    (!agent.workspaceId || agent.workspaceId === workspaceId)
  );
}

export function RepositoryDependencyAlerts({
  serverId,
  workspaceId,
  cwd,
}: {
  serverId: string;
  workspaceId: string;
  cwd: string;
}) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const active = useRetainedPanelActive();
  const compact = useIsCompactFormFactor();
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.dependencyAlerts === true,
  );
  const permissions = useSessionStore((state) => state.sessions[serverId]?.serverInfo?.permissions);
  const authorized =
    permissions?.includes("daemon.manage") === true && permissions.includes("workspace.read");
  const render = useRef({ active, client, authorized, supported });
  render.current = { active, client, authorized, supported };
  const createDraftWriter = useCallback(() => {
    const readAuthority = () => {
      const live = useSessionStore.getState().sessions[serverId];
      const host = getHostRuntimeStore().getSnapshot(serverId);
      const workspace = live?.workspaces.get(workspaceId);
      return {
        permissions: live?.serverInfo?.permissions,
        clientGeneration: live?.clientGeneration ?? null,
        runtimeGeneration: host?.clientGeneration ?? null,
        connectionEpoch: host?.connectionEpoch ?? null,
        connected: isHostRuntimeConnected(host),
        authFailed: !!host?.authFailureReason,
        clientMatches: !!client && host?.client === client,
        workspacePresent: !!workspace && workspace.workspaceDirectory === cwd,
        projectId: workspace?.projectId ?? null,
        cwd: workspace?.workspaceDirectory ?? cwd,
      };
    };
    const initial = readAuthority();
    if (!initial.workspacePresent || !initial.permissions?.includes("daemon.manage"))
      throw new Error("DEPENDENCY_ALERTS_SCOPE_CHANGED");
    const authority = createVerificationAuthority(readAuthority);
    const workspaceKey = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
    if (!workspaceKey) throw new Error("DEPENDENCY_ALERTS_SCOPE_CHANGED");
    const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
    return async (text: string, owned: () => boolean) => {
      let targetAgent: string | null = null;
      const current = () => {
        const agent = targetAgent
          ? useSessionStore.getState().sessions[serverId]?.agents.get(targetAgent)
          : undefined;
        return (
          owned() &&
          render.current.active &&
          render.current.authorized &&
          render.current.supported &&
          render.current.client === client &&
          authority.isCurrent() &&
          useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey] === layout &&
          (!targetAgent || eligibleAgent(agent, workspaceId, cwd))
        );
      };
      if (!current()) return false;
      const result = await attachAgentNote({
        serverId,
        workspaceId,
        compact,
        text,
        isActive: current,
        isTargetAllowed: (target) => {
          if (!current()) return false;
          if (target.kind === "draft") return true;
          const agent = useSessionStore.getState().sessions[serverId]?.agents.get(target.agentId);
          const allowed = eligibleAgent(agent, workspaceId, cwd);
          if (allowed) targetAgent = target.agentId;
          return allowed;
        },
      });
      return !!result;
    };
  }, [serverId, workspaceId, cwd, client, compact]);
  return (
    <>
      {!authorized ? <Text>{t("dependencyAlerts.needsFullAccess")}</Text> : null}
      <RetainedPanel active={active && authorized}>
        <DependencyAlertsPanel
          client={connected ? client : null}
          workspaceId={workspaceId}
          cwd={cwd}
          active={active && connected && authorized}
          supported={supported}
          createDraftWriter={createDraftWriter}
        />
      </RetainedPanel>
    </>
  );
}
