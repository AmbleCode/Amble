import {
  countAppBadgeChats,
  type AppBadgeAgent,
  type AppBadgeMode,
} from "@getpaseo/protocol/app-badge";
import { deriveAgentStateBucket } from "@getpaseo/protocol/agent-state-bucket";
import { getParentAddressFromLabels } from "@getpaseo/protocol/agent-labels";
import type { AgentLifecycleStatus } from "@getpaseo/protocol/agent-lifecycle";

interface LiveAgent {
  id: string;
  provider: string;
  internal?: boolean;
  workspaceId?: string;
  labels: Record<string, string>;
  lifecycle: AgentLifecycleStatus;
  pendingPermissions: ReadonlyMap<string, unknown>;
  attention:
    | { requiresAttention: false }
    | { requiresAttention: true; attentionReason: "finished" | "error" | "permission" };
}

interface StoredAgent {
  id: string;
  provider: string;
  internal?: boolean;
  archivedAt?: string | null;
  workspaceId?: string;
  labels: Record<string, string>;
  lastStatus: AgentLifecycleStatus;
  requiresAttention?: boolean;
  attentionReason?: "finished" | "error" | "permission" | null;
}

export interface HostAppBadgeSources {
  serverId: string;
  listLive(): readonly LiveAgent[];
  listStored(): Promise<readonly StoredAgent[]>;
  /** Workspaces the agent directory shows: not archived, in a project that is not archived. */
  listActiveWorkspaceIds(): Promise<ReadonlySet<string>>;
  isProviderAvailable(provider: string): boolean;
}

/** The daemon's existing owners, read at send time. */
export function hostAppBadgeSources(deps: {
  serverId: string;
  agentManager: { listAgents(): readonly LiveAgent[] };
  agentStorage: { listActive(): Promise<readonly StoredAgent[]> };
  workspaces: {
    listActive(): Promise<
      ReadonlyArray<{
        workspaceId: string;
        projectId: string | null;
        archivedAt?: string | null;
      }>
    >;
  };
  projects: {
    list(): Promise<ReadonlyArray<{ projectId: string; archivedAt?: string | null }>>;
  };
  providers: { listRegisteredProviderIds(): Iterable<string> };
}): HostAppBadgeSources {
  return {
    serverId: deps.serverId,
    listLive: () => deps.agentManager.listAgents(),
    listStored: () => deps.agentStorage.listActive(),
    async listActiveWorkspaceIds() {
      const [workspaces, projects] = await Promise.all([
        deps.workspaces.listActive(),
        deps.projects.list(),
      ]);
      const active = new Set(
        projects.filter((project) => !project.archivedAt).map((project) => project.projectId),
      );
      return new Set(
        workspaces
          .filter(
            (workspace) =>
              !workspace.archivedAt &&
              (workspace.projectId === null || active.has(workspace.projectId)),
          )
          .map((workspace) => workspace.workspaceId),
      );
    },
    isProviderAvailable: (provider) =>
      new Set(deps.providers.listRegisteredProviderIds()).has(provider),
  };
}

/** Counts this computer's chats once, answering for whichever mode each phone chose. */
export type HostAppBadgeCounter = () => Promise<(mode: AppBadgeMode) => number>;

/**
 * The same chats the phone's agent directory counts (`fetch_agents` with `scope: "active"`, which
 * includes background agents): not internal, not archived, in an active workspace.
 */
export function createHostAppBadgeCounter(sources: HostAppBadgeSources): HostAppBadgeCounter {
  const parentOf = (labels: Record<string, string>): string | null => {
    const parent = getParentAddressFromLabels(labels, sources.serverId);
    // A parent on another computer leaves this agent top-level here, as in the phone's directory.
    return parent?.serverId === sources.serverId ? parent.agentId : null;
  };
  return async () => {
    const [stored, workspaces] = await Promise.all([
      sources.listStored(),
      sources.listActiveWorkspaceIds(),
    ]);
    const live = sources.listLive();
    const liveIds = new Set(live.map((agent) => agent.id));
    const shown = (agent: { internal?: boolean; workspaceId?: string }) =>
      !agent.internal && agent.workspaceId !== undefined && workspaces.has(agent.workspaceId);
    const agents: AppBadgeAgent[] = [];
    for (const agent of live) {
      if (!shown(agent)) continue;
      agents.push({
        id: agent.id,
        parentAgentId: parentOf(agent.labels),
        bucket: deriveAgentStateBucket({
          status: agent.lifecycle,
          pendingPermissionCount: agent.pendingPermissions.size,
          requiresAttention: agent.attention.requiresAttention,
          attentionReason: agent.attention.requiresAttention
            ? agent.attention.attentionReason
            : null,
        }),
      });
    }
    for (const record of stored) {
      if (liveIds.has(record.id) || record.archivedAt || !shown(record)) continue;
      if (!sources.isProviderAvailable(record.provider)) continue;
      agents.push({
        id: record.id,
        parentAgentId: parentOf(record.labels),
        bucket: deriveAgentStateBucket({
          // An unloaded agent has no open turn, whatever status it was saved with.
          status: record.lastStatus === "running" ? "idle" : record.lastStatus,
          requiresAttention: record.requiresAttention ?? false,
          attentionReason: record.attentionReason ?? null,
        }),
      });
    }
    return (mode) => countAppBadgeChats(agents, mode);
  };
}
