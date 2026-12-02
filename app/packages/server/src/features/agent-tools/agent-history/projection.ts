import type { FetchAgentHistoryResponseMessage } from "@getpaseo/protocol/messages";

type HistoryEntry = FetchAgentHistoryResponseMessage["payload"]["entries"][number];

/** Omit provider resume metadata only from the paginated History reply. */
export function projectAgentHistoryEntries(entries: readonly HistoryEntry[]): HistoryEntry[] {
  return entries.map((entry) => {
    const persistence = entry.agent.persistence;
    if (persistence === null) {
      return { ...entry, agent: { ...entry.agent } };
    }
    const { metadata: _metadata, ...handle } = persistence;
    return { ...entry, agent: { ...entry.agent, persistence: handle } };
  });
}
