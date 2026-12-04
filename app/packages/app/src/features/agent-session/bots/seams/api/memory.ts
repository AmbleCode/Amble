// What Bots remember. Amble keeps each Bot's memories with the agent of its newest bound chat; this
// lists every Bot's, each marked with the Bot it belongs to (`formedByBotId`).
import type { SongSpecialistMemory } from "@getpaseo/protocol/song-knowledge";
import type {
  ListMemoriesParams,
  Memory,
  MemoryPage,
} from "../../upstream/base/mobile/src/api/generated/model";
import { askHost } from "../host";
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
