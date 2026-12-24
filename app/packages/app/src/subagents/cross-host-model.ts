import type { HostRuntimeSnapshot } from "@/runtime/host-runtime";
import type { Agent, SessionState } from "@/stores/session-store";
import { deriveSidebarStateBucket, type SidebarStateBucket } from "@/utils/sidebar-agent-state";

export type CrossHostDirectoryState =
  | "loading"
  | "offline"
  | "denied"
  | "unsupported"
  | "failed"
  | "stale"
  | "ready";

/** Full text for tooltips/accessibility; row layout owns responsive truncation. */
export function crossHostAgentLabel(computer: string, model: string): string {
  return `${computer.trim()} - ${model}`;
}

type DirectorySession = Pick<SessionState, "agents" | "client" | "serverInfo" | "workspaces">;
type DirectoryRuntime = Pick<
  HostRuntimeSnapshot,
  "connectionStatus" | "client" | "agentDirectoryStatus" | "hasEverLoadedAgentDirectory"
>;

/** Read only the directory belonging to the current authenticated connection. */
export function crossHostDirectoryState(
  serverId: string,
  session: DirectorySession | undefined,
  runtime: DirectoryRuntime | null,
): CrossHostDirectoryState {
  if (!runtime || runtime.connectionStatus === "idle" || runtime.connectionStatus === "connecting")
    return "loading";
  if (runtime.connectionStatus !== "online") return "offline";
  if (!session?.serverInfo || !runtime.client || runtime.client !== session.client)
    return "loading";
  if (session.serverInfo.serverId !== serverId) return "denied";
  const permissions = session.serverInfo.permissions;
  if (!permissions) return "unsupported";
  // workspace.read alone also belongs to App-only viewers. Both are needed for agent access.
  if (!permissions.includes("workspace.read") || !permissions.includes("workspace.write"))
    return "denied";
  if (runtime.agentDirectoryStatus === "error_before_first_success") return "failed";
  if (runtime.agentDirectoryStatus === "error_after_ready") return "stale";
  if (!runtime.hasEverLoadedAgentDirectory) return "loading";
  return "ready";
}

export function crossHostAgentBucket(agent: Agent) {
  let status = agent.status;
  if (agent.turn.phase === "open") status = "running";
  else if (status === "running") status = "idle";
  return deriveSidebarStateBucket({
    status,
    pendingPermissionCount: agent.pendingPermissions.length,
    requiresAttention: agent.requiresAttention,
    attentionReason: agent.attentionReason ?? null,
  });
}

/** Only successful creations by this chat enter its remote child list. */
export function crossHostDirectoryAgents(
  state: CrossHostDirectoryState,
  session: DirectorySession | undefined,
  childIds: ReadonlySet<string>,
): Agent[] {
  if (!session || (state !== "ready" && state !== "stale")) return [];
  const priority: Record<SidebarStateBucket, number> = {
    needs_input: 0,
    failed: 1,
    attention: 2,
    running: 3,
    waiting: 4,
    done: 5,
  };
  return [...session.agents.values()]
    .filter(
      (agent) =>
        childIds.has(agent.id) &&
        !agent.archivedAt &&
        agent.serverId === session.serverInfo?.serverId,
    )
    .sort(
      (left, right) =>
        priority[crossHostAgentBucket(left)] - priority[crossHostAgentBucket(right)] ||
        right.lastActivityAt.getTime() - left.lastActivityAt.getTime() ||
        left.id.localeCompare(right.id),
    );
}
