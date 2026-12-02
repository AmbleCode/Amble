import type { Agent } from "@/stores/session-store";
import { isTopLevelActivityAgent } from "@/utils/top-level-agent-activity";
import { normalizeWorkspaceOpaqueId } from "@/utils/workspace-identity";
import type { LibraryDirectoryHost } from "./directory-selection";

/** Visit each host's agents once, retaining insertion order for equal timestamps. */
export function buildLibraryConversationTitles(
  placements: readonly { serverId: string; workspaceId: string; workspaceKey: string }[],
  directory: readonly LibraryDirectoryHost[],
): ReadonlyMap<string, string> {
  const latestByServer = new Map<string, Map<string | null, Agent>>();
  for (const host of directory) {
    const latestByWorkspace = new Map<string | null, Agent>();
    for (const agent of host.agents.values()) {
      if (!isTopLevelActivityAgent(agent, host.agents) || !agent.title?.trim()) continue;
      const workspaceId = normalizeWorkspaceOpaqueId(agent.workspaceId);
      const latest = latestByWorkspace.get(workspaceId);
      if (!latest || agent.lastActivityAt.getTime() > latest.lastActivityAt.getTime()) {
        latestByWorkspace.set(workspaceId, agent);
      }
    }
    latestByServer.set(host.serverId, latestByWorkspace);
  }
  const result = new Map<string, string>();
  for (const placement of placements) {
    const latest = latestByServer
      .get(placement.serverId)
      ?.get(normalizeWorkspaceOpaqueId(placement.workspaceId));
    if (latest?.title) result.set(placement.workspaceKey, latest.title);
  }
  return result;
}
