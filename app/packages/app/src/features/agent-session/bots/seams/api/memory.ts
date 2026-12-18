// What Bots remember. Amble keeps each Bot's memories with the agent of its newest bound chat; this
// lists every Bot's (or, while a place is scoped to one Bot, that Bot's), each marked with the Bot
// it belongs to (`formedByBotId`). A memory is changed or removed where it is kept, against the
// revision that was read, as Amble's memory page does. A new one is written only inside a scope:
// it belongs to one Bot, which the place that names the scope has chosen.
import type { BotMemoryMark, BotSpecialistMemory } from "@getpaseo/protocol/bot-knowledge";
import type {
  ListMemoriesParams,
  Memory,
  MemoryPage,
  UpdateMemoryRequest,
} from "../../upstream/base/mobile/src/api/generated/model";
import { curateMemories, type MemoryView } from "../../knowledge/curation";
import { ApiError, declined, notAvailable } from "../errors";
import { askHost, requireHost, sendToHost, type SeamHost } from "../host";
import { hostFeature } from "../principal";
import { botNotFound, chatsOf, iso, newId, page, readBotsDocument } from "./shared";
import { keepAsWritten } from "../../kit/strings/own-words";

export { MEMORY_VIEWS, type MemoryView } from "../../knowledge/curation";

/** A memory with the person's pin or archive on it. */
export type CuratedMemoryRow = Memory & { pinned: boolean; archived: boolean };

export interface CuratedMemoryPage extends Omit<MemoryPage, "memories"> {
  memories: CuratedMemoryRow[];
  /** How many memories each view holds; absent where there is no Bot memory at all. */
  counts?: Record<MemoryView, number>;
  /** COMPAT(botMemoryCuration): whether this computer can pin and archive. */
  curates?: boolean;
}

/** The most a memory holds, as the host takes it. */
export const MEMORY_MAX_CHARACTERS = 4000;
/** The most a memory's title holds, as the host takes it. */
const TITLE_MAX_CHARACTERS = 160;

let scopedBotId: string | null = null;

/**
 * Narrows the memory list, and says whose a new memory is, to one Bot. The Memory place sets it
 * while it is shown and clears it when it goes (and forgets what it read for another scope, so
 * one Bot's memories are never shown as another's). Returns the way to clear it.
 */
export function scopeMemoriesTo(botId: string | null): () => void {
  scopedBotId = botId;
  return () => {
    if (scopedBotId === botId) scopedBotId = null;
  };
}

/**
 * The agent a Bot's memories are kept with on one computer: the one its newest chat there runs. A
 * chat on another computer is that computer's, and is never asked or written through this one.
 */
function memoryAgentOf(
  document: Parameters<typeof chatsOf>[0],
  botId: string,
  serverId: string,
): string | null {
  const chats = chatsOf(document, botId);
  return chats.find((chat) => chat.agentId && chat.serverId === serverId)?.agentId ?? null;
}

/** The Bot memories are scoped to, or null for every Bot's. */
export function memoryScope(): string | null {
  return scopedBotId;
}

function memoryOf(
  memory: BotSpecialistMemory,
  bot: { id: string; name: string },
  mark?: BotMemoryMark,
): CuratedMemoryRow {
  const at = iso(memory.updatedAt) ?? new Date(0).toISOString();
  const byPerson = memory.origin.method === "explicit-save";
  // "Memory" is the title Amble gives a memory with none of its own.
  keepAsWritten(memory.text, memory.title === "Memory" ? null : memory.title, bot.name);
  return {
    id: memory.id,
    content: memory.text,
    // Who it came from, in words. A Bot with no name reads as "A Bot".
    provenance: byPerson ? "You" : bot.name,
    sourceId: null,
    enabled: memory.enabled,
    // A memory a Bot formed is kept only once the person approved the proposal that made it (the
    // host saves it on that decision), so there is no review left to ask for.
    reviewState: "confirmed",
    formedBy: byPerson ? "person" : "bot",
    formedByBotId: byPerson ? null : bot.id,
    sourceApp: null,
    sourceLink: null,
    observedAt: null,
    createdAt: iso(memory.origin.createdAt) ?? at,
    updatedAt: at,
    pinned: !!mark?.pinned,
    archived: !!mark?.archived,
  };
}

/** One Bot's pins and archive; none where the computer keeps none or cannot be read. */
async function marksOf(agentId: string, host: SeamHost): Promise<BotMemoryMark[]> {
  if (!hostFeature("botMemoryCuration")) return [];
  return askHost((client) => client.botKnowledge({ action: "list_memory_marks", agentId }), host)
    .then((result) => (result.type === "memory-marks" ? result.marks : []))
    .catch(() => []);
}

/**
 * Every Bot's memories that are not deleted, pinned first, narrowed to one view (all of them that
 * are not archived by default). A host without Bot knowledge has none.
 */
export async function listMemories(
  _organizationId: string,
  _personId: string,
  params?: ListMemoriesParams & { view?: MemoryView },
): Promise<CuratedMemoryPage> {
  if (!hostFeature("botKnowledge")) return { memories: [], nextCursor: null };
  // One computer for the whole list, so a change of computer never mixes two computers' answers.
  const host = requireHost();
  const { document } = await readBotsDocument(host);
  const memories: CuratedMemoryRow[] = [];
  const scope = scopedBotId;
  for (const bot of document.bots) {
    if (scope && bot.id !== scope) continue;
    const agentId = memoryAgentOf(document, bot.id, host.serverId);
    if (!agentId) continue;
    const result = await askHost(
      (client) => client.botKnowledge({ action: "snapshot", agentId }),
      host,
    );
    if (result.type !== "snapshot") continue;
    const marks = await marksOf(agentId, host);
    for (const memory of result.snapshot.memories) {
      const mark = marks.find((row) => row.memoryId === memory.id);
      if (!memory.deleted) memories.push(memoryOf(memory, bot, mark));
    }
  }
  const { shown, counts } = curateMemories(
    memories,
    (row) => ({ written: row.formedBy === "person", pinned: row.pinned, archived: row.archived }),
    params?.view ?? "all",
  );
  const { items, nextCursor } = page(shown, params);
  return { memories: items, nextCursor, counts, curates: hostFeature("botMemoryCuration") };
}

/** A live memory with the Bot and agent it is kept with. */
async function findMemory(
  memoryId: string,
  host: SeamHost,
): Promise<{ memory: BotSpecialistMemory; agentId: string; bot: { id: string; name: string } }> {
  if (hostFeature("botKnowledge")) {
    const { document } = await readBotsDocument(host);
    for (const bot of document.bots) {
      const agentId = memoryAgentOf(document, bot.id, host.serverId);
      if (!agentId) continue;
      const result = await askHost(
        (client) => client.botKnowledge({ action: "snapshot", agentId }),
        host,
      );
      if (result.type !== "snapshot") continue;
      const memory = result.snapshot.memories.find((row) => row.id === memoryId && !row.deleted);
      if (memory) return { memory, agentId, bot };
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
  const { memory, agentId, bot } = await findMemory(memoryId, host);
  const result = await sendToHost(
    "BOT_KNOWLEDGE_OUTCOME_UNKNOWN",
    (client) =>
      client.botKnowledge({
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
    throw new ApiError("The memory could not be saved.", 409, "BOT_KNOWLEDGE_CONFLICT");
  }
  return memoryOf(result.memory, bot);
}

/** Pins, unpins, archives or restores a memory, against the revision that was read. */
export async function markMemory(
  _organizationId: string,
  _personId: string,
  memoryId: string,
  change: { pinned?: boolean; archived?: boolean },
): Promise<void> {
  if (!hostFeature("botMemoryCuration")) throw notAvailable("Pinning and archiving memories");
  const host = requireHost();
  const { memory, agentId } = await findMemory(memoryId, host);
  await sendToHost(
    "BOT_KNOWLEDGE_OUTCOME_UNKNOWN",
    (client) =>
      client.botKnowledge({
        action: "set_memory_mark",
        agentId,
        memoryId,
        expectedRevision: memory.revision,
        ...change,
      }),
    host,
  );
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
    "BOT_KNOWLEDGE_OUTCOME_UNKNOWN",
    (client) =>
      client.botKnowledge({
        action: "delete_memory",
        agentId,
        memoryId,
        expectedRevision: memory.revision,
      }),
    host,
  );
}

/** Sends of a new memory whose outcome is not known, by Bot and words, so a retry reuses the id. */
const unknownCreates = new Map<string, string>();

function titleOf(words: string): string {
  const line = (words.split("\n").find((row) => row.trim()) ?? words).trim();
  return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line;
}

/**
 * Adds a memory to the Bot the Memory place is scoped to, written by the person as an explicit
 * save. With no scope there is no Bot to keep it, and nothing is sent. A retry after an outcome
 * that was not known uses the same memory id, so it can never be kept twice.
 */
export async function createMemory(
  _organizationId: string,
  _personId: string,
  request: { content: string },
): Promise<Memory> {
  const botId = scopedBotId;
  if (!botId) throw notAvailable("Adding a memory without choosing its Bot");
  const text = request.content.trim();
  if (!text) throw new ApiError("Write what the Bot should remember.", 422, "MEMORY_EMPTY");
  if (text.length > MEMORY_MAX_CHARACTERS) {
    throw new ApiError(
      `A memory holds up to ${MEMORY_MAX_CHARACTERS} characters.`,
      422,
      "MEMORY_TOO_LONG",
    );
  }
  const host = requireHost();
  if (!hostFeature("botKnowledge")) throw notAvailable("Memory on this computer");
  const { document } = await readBotsDocument(host);
  const bot = document.bots.find((row) => row.id === botId);
  if (!bot) throw botNotFound(botId);
  const agentId = memoryAgentOf(document, botId, host.serverId);
  if (!agentId) {
    throw new ApiError(
      "Send this Bot a message first: it keeps what it remembers with its chat.",
      409,
      "MEMORY_BOT_NOT_STARTED",
    );
  }
  const key = `${host.serverId}\u0000${botId}\u0000${text}`;
  const memoryId = unknownCreates.get(key) ?? newId();
  unknownCreates.set(key, memoryId);
  const result = await sendToHost(
    "BOT_KNOWLEDGE_OUTCOME_UNKNOWN",
    (client) =>
      client.botKnowledge({
        action: "save_memory",
        agentId,
        memoryId,
        expectedRevision: 0,
        title: titleOf(text).slice(0, TITLE_MAX_CHARACTERS) || "Memory",
        text,
        enabled: true,
      }),
    host,
  );
  if (result.type !== "memory") {
    throw new ApiError("The memory could not be saved.", 409, "BOT_KNOWLEDGE_CONFLICT");
  }
  unknownCreates.delete(key);
  return memoryOf(result.memory, bot);
}

// Memory sources are kept with each Bot's settings.
export const createMemorySource = declined("Memory sources here");
export const updateMemorySource = declined("Memory sources here");
export const deleteMemorySource = declined("Memory sources here");
export const syncMemorySource = declined("Memory sources here");
