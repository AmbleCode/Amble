import type { TranscriptRow } from "./transcript.js";

interface TailPage {
  rows: ReadonlyArray<{ seqEnd: number; timestamp: string; item: TranscriptRow["item"] }>;
  hasOlder: boolean;
}

export interface RoomTailPorts {
  isLoaded(agentId: string): boolean;
  /** The host's disposable history snapshot, or null when it has no current one. */
  readCachedPage(agentId: string): Promise<TailPage | null>;
  /**
   * The newest rows from the canonical store, or null when it holds nothing for this agent. It must
   * stay bounded by `limit`: a room is read on every open, so it may never read a whole conversation.
   */
  readStoredTail(agentId: string, limit: number): Promise<TailPage | null>;
}

/**
 * One conversation's newest rows for a room read, without launching or resuming a provider. A loaded
 * agent is read from the canonical store; an unloaded one from the history snapshot first. With
 * neither, the answer is "unavailable", never an empty conversation.
 */
export function createRoomTailReader(ports: RoomTailPorts) {
  return async (agentId: string, limit: number) => {
    const cached = ports.isLoaded(agentId) ? null : await ports.readCachedPage(agentId);
    const page = cached ?? (await ports.readStoredTail(agentId, limit));
    if (!page) return { rows: [], hasOlder: false, unavailable: true };
    const rows = page.rows.slice(-limit);
    return {
      rows: rows.map((row) => ({ seq: row.seqEnd, timestamp: row.timestamp, item: row.item })),
      hasOlder: page.hasOlder || page.rows.length > rows.length,
      ...(!ports.isLoaded(agentId) && !cached && rows.length === 0 ? { unavailable: true } : {}),
    };
  };
}
