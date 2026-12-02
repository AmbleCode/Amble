import { getParentAgentIdFromLabels, type AgentLabelSource } from "@getpaseo/protocol/agent-labels";
import { AGENT_MULTITASK_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { PaseoToolInputError } from "./types.js";

interface ArchiveTargetDependencies {
  getLiveAgent(id: string): AgentLabelSource | null;
  getStoredAgent(id: string): Promise<AgentLabelSource | null>;
}

function refuseArchive(message: string): never {
  throw new PaseoToolInputError(`${AGENT_MULTITASK_DIAGNOSTIC_CODES.DISPATCH_INVALID}: ${message}`);
}

/** Keep an accidental child self-archive from closing its parent and sibling work. */
export async function assertAgentArchiveTarget(
  callerAgentId: string | undefined,
  targetAgentId: string,
  dependencies: ArchiveTargetDependencies,
): Promise<void> {
  if (!callerAgentId || callerAgentId === targetAgentId) return;
  const visited = new Set<string>();
  const liveParents = new Map<string, string | null>();
  let currentId: string | null = callerAgentId;
  while (currentId) {
    if (currentId === targetAgentId)
      refuseArchive(
        "A subagent cannot archive its parent or ancestor. Use your own agent ID to archive yourself.",
      );
    if (visited.has(currentId)) refuseArchive("The caller's parent chain contains a cycle.");
    visited.add(currentId);
    const live = dependencies.getLiveAgent(currentId);
    const agent = live ?? (await dependencies.getStoredAgent(currentId));
    if (!agent)
      refuseArchive("The caller's parent chain is unavailable. Refresh the chat and try again.");
    const parentId = getParentAgentIdFromLabels(agent.labels);
    if (live) liveParents.set(currentId, parentId);
    currentId = parentId;
  }
  for (const [id, parentId] of liveParents) {
    const current = dependencies.getLiveAgent(id);
    if (!current || getParentAgentIdFromLabels(current.labels) !== parentId)
      refuseArchive("The caller's parent chain changed. Refresh the chat and try again.");
  }
}
