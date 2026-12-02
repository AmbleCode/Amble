import type { ManagerDeliverable, ManagerPlacement } from "@getpaseo/protocol/manager";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { navigateToAgent } from "@/utils/navigate-to-agent";
import type { AgentArtifactItem } from "@/features/agent-session/agent-artifacts";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { normalizeAgentSnapshot } from "@/utils/agent-snapshots";
import { rememberManagerReturn } from "./return-navigation";

/** Match the physical host identity advertised on the authenticated connection. */
export function managerTargetServerId(hostId: string): string | null {
  const sessions = useSessionStore.getState().sessions;
  return (
    Object.keys(sessions).find(
      (serverId) =>
        sessions[serverId]?.serverInfo?.serverId === hostId &&
        sessions[serverId]?.serverInfo?.permissions?.includes("workspace.write") &&
        getHostRuntimeStore().getSnapshot(serverId)?.connectionStatus === "online",
    ) ?? null
  );
}

async function managerWorkspace(
  client: Pick<DaemonClient, "fetchWorkspaces">,
  projectId: string,
  workspaceId: string,
) {
  const result = await client.fetchWorkspaces({ filter: { projectId }, page: { limit: 200 } });
  return (
    result.entries.find((entry) => entry.id === workspaceId && entry.projectId === projectId) ??
    null
  );
}

export async function openManagerConversation(
  placement: ManagerPlacement,
  isCurrent: () => boolean = () => true,
  origin?: Parameters<typeof rememberManagerReturn>[2],
): Promise<boolean> {
  if (!isCurrent()) return false;
  const serverId = managerTargetServerId(placement.hostId);
  if (!serverId || (placement.availability && placement.availability !== "available")) return false;
  const client = getHostRuntimeStore().getSnapshot(serverId)?.client;
  if (!client) return false;
  const result = await client.fetchAgent({ agentId: placement.agentId });
  const agent = result?.agent;
  const workspace = await managerWorkspace(client, placement.projectId, placement.workspaceId);
  if (
    !isCurrent() ||
    getHostRuntimeStore().getSnapshot(serverId)?.client !== client ||
    managerTargetServerId(placement.hostId) !== serverId ||
    !agent ||
    agent.workspaceId !== placement.workspaceId ||
    !workspace
  )
    return false;
  // Workspace reconciliation needs the admitted placement before selecting its tab.
  getHostRuntimeStore().acceptAgentSnapshot(serverId, normalizeAgentSnapshot(agent, serverId));
  if (origin) rememberManagerReturn(serverId, placement.agentId, origin);
  navigateToAgent({ serverId, agentId: placement.agentId, workspaceId: placement.workspaceId });
  return true;
}

export async function resolveManagerArtifact(
  deliverable: ManagerDeliverable,
): Promise<{ serverId: string; artifact: AgentArtifactItem } | null> {
  if (deliverable.availability !== "available") return null;
  const serverId = managerTargetServerId(deliverable.hostId);
  if (!serverId) return null;
  const client = getHostRuntimeStore().getSnapshot(serverId)?.client;
  if (!client) return null;
  const workspace = await managerWorkspace(client, deliverable.projectId, deliverable.workspaceId);
  const cwd = workspace?.workspaceDirectory;
  if (
    !cwd ||
    getHostRuntimeStore().getSnapshot(serverId)?.client !== client ||
    managerTargetServerId(deliverable.hostId) !== serverId
  )
    return null;
  return {
    serverId,
    artifact: {
      kind: "generated",
      id: JSON.stringify([deliverable.id, deliverable.revision, deliverable.digest]),
      label: deliverable.name,
      mimeType: deliverable.mimeType,
      byteSize: deliverable.sizeBytes,
      path: deliverable.path,
      cwd,
      tier: "deliverable",
    },
  };
}
