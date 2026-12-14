import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore, type SessionState } from "@/stores/session-store";
import type { CallableChat } from "./model";

/** A connected computer's top-level chats, if this device may write to them. */
function writableChats(serverId: string, session: SessionState): CallableChat[] {
  const client = getHostRuntimeStore().getClient(serverId);
  const permissions = client?.getLastServerInfoMessage()?.permissions;
  if (!permissions?.includes("workspace.read") || !permissions.includes("workspace.write"))
    return [];
  return [...session.agents.values()].flatMap((agent) => {
    const workspace = agent.workspaceId ? session.workspaces.get(agent.workspaceId) : null;
    if (agent.archivedAt || agent.parentAgentId || !workspace || workspace.archivingAt) return [];
    return {
      serverId,
      agentId: agent.id,
      title: agent.title?.trim() || workspace.projectDisplayName,
      lastActivityAt: agent.lastActivityAt.getTime(),
    };
  });
}

/** Chats on connected computers, and whether any computer is still loading. */
export function readCallableChats(): { chats: CallableChat[]; loading: boolean } {
  const runtime = getHostRuntimeStore();
  const { sessions } = useSessionStore.getState();
  const chats: CallableChat[] = [];
  const hosts = runtime.getHosts();
  // No host yet means the app is still starting.
  let loading = hosts.length === 0;
  for (const { serverId } of hosts) {
    const status = runtime.getSnapshot(serverId)?.connectionStatus;
    const session = sessions[serverId];
    if (status === "online" && session?.hasHydratedAgents)
      chats.push(...writableChats(serverId, session));
    else if (status !== "offline" && status !== "error") loading = true;
  }
  return { chats, loading };
}
