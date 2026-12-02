/**
 * Undo brings back only what this archive took down. Internal agents are retired rather
 * than archived, and an agent loaded only to read its history was archived before this
 * request.
 */
export function restorableAgentIds(
  agentIdsToArchive: readonly string[],
  liveAgents: readonly { id: string; internal?: boolean }[],
  storedRecords: readonly { id: string; archivedAt?: string | null }[],
): Set<string> {
  const restorable = new Set(agentIdsToArchive);
  for (const agent of liveAgents) {
    if (agent.internal) restorable.delete(agent.id);
  }
  for (const record of storedRecords) {
    if (record.archivedAt) restorable.delete(record.id);
  }
  return restorable;
}
