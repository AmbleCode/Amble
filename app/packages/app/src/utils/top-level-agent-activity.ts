import type { Agent } from "@/stores/session-store";
import { isSidebarHiddenAgent } from "@/features/conversations/side-chat/model";
import {
  aggregateSidebarStateBuckets,
  deriveSidebarStateBucket,
  type SidebarStateBucket,
} from "./sidebar-agent-state";

/** One visible activity unit is a top-level agent; its children roll up. */
export function isTopLevelActivityAgent(
  agent: Agent,
  _agents: ReadonlyMap<string, Agent>,
): boolean {
  if (agent.archivedAt || isSidebarHiddenAgent(agent)) return false;
  if (!agent.workspaceId && !agent.projectPlacement) return false;
  // A child belongs to its parent even when an orchestrator placed it in another
  // workspace. Never count it as a top-level row while its parent is hydrating.
  return !agent.parentAgentId;
}

function ownBucket(agent: Agent): SidebarStateBucket {
  let status = agent.status;
  if (agent.turn.phase === "open") status = "running";
  else if (status === "running") status = "idle";
  return deriveSidebarStateBucket({
    status,
    pendingPermissionCount: agent.pendingPermissions.length,
    requiresAttention: agent.requiresAttention,
    attentionReason: agent.attentionReason ?? null,
    backgroundWork: agent.backgroundWork,
  });
}

/** Directory-local batch projection; child ancestry is walked once instead of once per root. */
export function buildTopLevelAgentActivityBuckets(
  agents: ReadonlyMap<string, Agent>,
): ReadonlyMap<string, SidebarStateBucket> {
  const buckets = new Map<string, SidebarStateBucket>();
  for (const agent of agents.values()) {
    if (isTopLevelActivityAgent(agent, agents)) buckets.set(agent.id, ownBucket(agent));
  }
  for (const candidate of agents.values()) {
    if (candidate.archivedAt || candidate.background || !candidate.parentAgentId) continue;
    let parentId: string | null | undefined = candidate.parentAgentId;
    const visited = new Set<string>();
    while (parentId && !visited.has(parentId)) {
      const rootBucket = buckets.get(parentId);
      if (rootBucket) {
        buckets.set(parentId, aggregateSidebarStateBuckets([rootBucket, ownBucket(candidate)]));
        break;
      }
      visited.add(parentId);
      parentId = agents.get(parentId)?.parentAgentId;
    }
  }
  return buckets;
}

/** Child work can keep a parent active even if the parent's own turn is idle. */
export function topLevelAgentActivityBucket(
  root: Agent,
  agents: ReadonlyMap<string, Agent>,
): SidebarStateBucket {
  const buckets: SidebarStateBucket[] = [ownBucket(root)];
  for (const candidate of agents.values()) {
    // Background agents work without announcing themselves; the host leaves them out too.
    if (candidate.id === root.id || candidate.archivedAt || candidate.background) continue;
    let parentId = candidate.parentAgentId;
    const visited = new Set<string>();
    while (parentId && !visited.has(parentId)) {
      if (parentId === root.id) {
        buckets.push(ownBucket(candidate));
        break;
      }
      visited.add(parentId);
      parentId = agents.get(parentId)?.parentAgentId ?? null;
    }
  }
  return aggregateSidebarStateBuckets(buckets);
}
