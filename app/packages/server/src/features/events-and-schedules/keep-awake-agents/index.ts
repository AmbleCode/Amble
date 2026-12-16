/** Statuses that mean an agent is doing work or about to start doing it. */
const RUNNING_AGENT_STATUSES: ReadonlySet<string> = new Set(["initializing", "running"]);

export function isRunningAgentStatus(status: string | null | undefined): boolean {
  return status !== null && status !== undefined && RUNNING_AGENT_STATUSES.has(status);
}

/** Counts live agents, including background ones, that are starting or running. */
export function countRunningAgents(
  agents: readonly { lifecycle?: string | null }[],
): number {
  let count = 0;
  for (const agent of agents) {
    if (isRunningAgentStatus(agent.lifecycle)) count += 1;
  }
  return count;
}
