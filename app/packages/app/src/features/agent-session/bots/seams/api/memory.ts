// What Bots remember. Amble keeps each Bot's memories with the agent of its newest bound chat; this
// lists every Bot's, each marked with the Bot it belongs to (`formedByBotId`). A memory is changed
// or removed where it is kept, against the revision that was read, as Amble's memory page does.
import type { SongSpecialistMemory } from "@getpaseo/protocol/song-knowledge";
import type {
  ListMemoriesParams,
  Memory,
  MemoryPage,
  UpdateMemoryRequest,
} from "../../upstream/base/mobile/src/api/generated/model";
import { ApiError, declined, notAvailable } from "../errors";
import { askHost, requireHost, sendToHost, type SeamHost } from "../host";
import { hostFeature } from "../principal";
import { boundAgentOf, iso, page, readBotsDocument } from "./shared";

function memoryOf(memory: SongSpecialistMemory, botId: string): Memory {
  const at = iso(memory.updatedAt) ?? new Date(0).toISOString();
  const byPerson = memory.origin.method === "explicit-save";
  return {
    id: memory.id,
    content: memory.text,
    provenance: memory.title,
    sourceId: null,
    enabled: memory.enabled,
    reviewState: byPerson ? "confirmed" : "unreviewed",
    formedBy: byPerson ? "person" : "bot",
    formedByBotId: byPerson ? null : botId,
    sourceApp: null,
    sourceLink: null,
    observedAt: null,
    createdAt: iso(memory.origin.createdAt) ?? at,
    updatedAt: at,
  };
}

/** Every Bot's memories that are not deleted. A host without Bot knowledge has none. */
export async function listMemories(
  _organizationId: string,
  _personId: string,
  params?: ListMemoriesParams,
): Promise<MemoryPage> {
  if (!hostFeature("songKnowledge")) return { memories: [], nextCursor: null };
  const { document } = await readBotsDocument();
  const memories: Memory[] = [];
  for (const bot of document.bots) {
    const agentId = boundAgentOf(document, bot.id);
    if (!agentId) continue;
    const result = await askHost((client) => client.songKnowledge({ action: "snapshot", agentId }));
    if (result.type !== "snapshot") continue;
    for (const memory of result.snapshot.memories) {
      if (!memory.deleted) memories.push(memoryOf(memory, bot.id));
    }
  }
  const { items, nextCursor } = page(memories, params);
  return { memories: items, nextCursor };
}

/** A live memory with the Bot and agent it is kept with. */
async function findMemory(
  memoryId: string,
  host: SeamHost,
): Promise<{ memory: SongSpecialistMemory; agentId: string; botId: string }> {
  if (hostFeature("songKnowledge")) {
    const { document } = await readBotsDocument(host);
    for (const bot of document.bots) {
      const agentId = boundAgentOf(document, bot.id);
      if (!agentId) continue;
      const result = await askHost(
        (client) => client.songKnowledge({ action: "snapshot", agentId }),
        host,
      );
      if (result.type !== "snapshot") continue;
      const memory = result.snapshot.memories.find((row) => row.id === memoryId && !row.deleted);
      if (memory) return { memory, agentId, botId: bot.id };
    }
  }
  throw new ApiError("This memory is not there.", 404, "MEMORY_NOT_FOUND");
}

/** Changes a memory's words or switches it on or off. */
export async function updateMemory(
  _organizationId: string,
  _personId: string,
  memoryId: string,
  request: UpdateMemoryRequest,
): Promise<Memory> {
  if (request.reviewState !== undefined) throw notAvailable("Reviewing a memory");
  const host = requireHost();
  const { memory, agentId, botId } = await findMemory(memoryId, host);
  const result = await sendToHost(
    "SONG_KNOWLEDGE_OUTCOME_UNKNOWN",
    (client) =>
      client.songKnowledge({
        action: "save_memory",
        agentId,
        memoryId,
        expectedRevision: memory.revision,
        title: memory.title,
        text: request.content?.trim() || memory.text,
        enabled: request.enabled ?? memory.enabled,
      }),
    host,
  );
  if (result.type !== "memory") {
    throw new ApiError("The memory could not be saved.", 409, "SONG_KNOWLEDGE_CONFLICT");
  }
  return memoryOf(result.memory, botId);
}

/** Removes a memory from the Bot that keeps it. The shared screen asks the person first. */
export async function deleteMemory(
  _organizationId: string,
  _personId: string,
  memoryId: string,
): Promise<void> {
  const host = requireHost();
  const { memory, agentId } = await findMemory(memoryId, host);
  await sendToHost(
    "SONG_KNOWLEDGE_OUTCOME_UNKNOWN",
    (client) =>
      client.songKnowledge({
        action: "delete_memory",
        agentId,
        memoryId,
        expectedRevision: memory.revision,
      }),
    host,
  );
}

// A new memory belongs to one Bot, so it is added from that Bot's own memory page, which knows the
// Bot. Memory sources are kept with each Bot's settings.
export const createMemory = declined("Adding a memory without choosing its Bot");
export const createMemorySource = declined("Memory sources here");
export const updateMemorySource = declined("Memory sources here");
export const deleteMemorySource = declined("Memory sources here");
export const syncMemorySource = declined("Memory sources here");
