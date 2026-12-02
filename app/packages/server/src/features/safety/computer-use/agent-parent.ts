import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";

interface LabelledAgent {
  labels?: Record<string, string>;
}

/** Where an agent's labels are read: the loaded agent, or its saved record. */
export interface AgentLabelRecords {
  live: { getAgent(agentId: string): LabelledAgent | null };
  saved: { get(agentId: string): Promise<LabelledAgent | null> };
}

/** The agent that started this one as its subagent. The records are bound after composition. */
export function parentAgentReader(records: () => AgentLabelRecords) {
  return async (agentId: string): Promise<string | null> => {
    const { live, saved } = records();
    const agent = live.getAgent(agentId) ?? (await saved.get(agentId));
    return getParentAgentIdFromLabels(agent?.labels);
  };
}
