/**
 * App-command lists (ADR-0333). With an agent: that agent's list, keyed by lifecycle state.
 * Without: every agent's list on one computer, which the Connections page invalidates after a
 * change.
 */
export function connectorAgentAppsQueryKey(serverId: string, agentId?: string, epoch?: string) {
  return agentId === undefined
    ? (["connectors", "agent-apps", serverId] as const)
    : (["connectors", "agent-apps", serverId, agentId, epoch ?? ""] as const);
}
