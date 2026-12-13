// The reads Scheduled & activity and Memories & research make from a computer. The current layout
// and the new one both hand them to the same pages, so the pages ask a computer the same way.
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { requestBotsKnowledge, supportsBotsKnowledge } from "../host-capabilities";
import type { BotsMemoryLoader } from "./memories-page";

/** Shared person-level facts ride the host's knowledge connection (Owner session only). */
export const PERSON_FACTS_PORT = {
  supported: supportsBotsKnowledge,
  request: requestBotsKnowledge,
};

/** Reads one computer's schedules for Scheduled & activity; null when it cannot answer. */
export async function loadBotsSchedules(serverId: string) {
  const store = getHostRuntimeStore();
  if (!isHostRuntimeConnected(store.getSnapshot(serverId))) return null;
  const result = await store.getClient(serverId)?.scheduleList();
  return result && !result.error ? result.schedules : null;
}

/** Reads one Bot chat's memories for Memories & research; null when the computer cannot answer. */
export const loadBotsMemories: BotsMemoryLoader = async (serverId, agentId) => {
  if (!supportsBotsKnowledge(serverId)) return null;
  try {
    const result = await requestBotsKnowledge(serverId, { action: "snapshot", agentId });
    return result.type === "snapshot" ? result.snapshot.memories : null;
  } catch {
    return null;
  }
};
