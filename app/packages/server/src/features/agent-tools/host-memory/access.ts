import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import type { AgentOwner } from "../../../server/agent/agent-owner.js";
import type { HostMemory } from "./store.js";

/** What is known about a chat, live, stored or still being created. */
export interface MemoryChatFacts {
  internal?: boolean;
  owner?: AgentOwner;
  labels?: Record<string, string>;
}

export interface MemoryAccessPorts {
  memory: HostMemory;
  facts(agentId: string): Promise<MemoryChatFacts | null>;
  /** A guest can write into the chat now, or a guest's message is being worked on. */
  isShared(agentId: string): boolean;
  botOf(agentId: string, facts: MemoryChatFacts): Promise<string | null>;
  /** A Bot's chat that carries no Bot label of its own. */
  isBotHelper(agentId: string): Promise<boolean>;
  isOwnerDevice(principalId: string): boolean;
}

const MAX_ANCESTORS = 16;

function ownedByTheOwner(ports: MemoryAccessPorts, owner: AgentOwner | undefined): boolean {
  if (!owner) return true;
  if (owner.kind !== "device") return false;
  try {
    return ports.isOwnerDevice(owner.principalId);
  } catch {
    return false; // Not a paired device: a chat channel's sender, or one since removed.
  }
}

async function othersCanWrite(ports: MemoryAccessPorts, agentId: string): Promise<boolean> {
  return ports.isShared(agentId) || (await ports.memory.wasShared(agentId));
}

/** A chat started by another chat inherits every restriction of the chats above it. */
async function ancestorsAllow(ports: MemoryAccessPorts, facts: MemoryChatFacts): Promise<boolean> {
  let parent = getParentAgentIdFromLabels(facts.labels ?? {});
  for (let depth = 0; parent; depth += 1) {
    const above = depth < MAX_ANCESTORS ? await ports.facts(parent) : null;
    if (!above || !ownedByTheOwner(ports, above.owner)) return false;
    if (await othersCanWrite(ports, parent)) return false;
    if ((await ports.botOf(parent, above)) !== null || (await ports.isBotHelper(parent)))
      return false;
    parent = getParentAgentIdFromLabels(above.labels ?? {});
  }
  return true;
}

/**
 * Which memory a chat reads, writes and searches; null for none. A Bot has its own. The owner's is
 * for chats the owner started, on this computer or a full-access device of theirs: never internal
 * helpers, app-only devices, chat channels, other computers' delegations, a Bot's helpers, or any
 * chat somebody else has been able to write into.
 */
export async function resolveChatMemory(
  ports: MemoryAccessPorts,
  agentId: string,
  known?: MemoryChatFacts,
): Promise<HostMemory | null> {
  const facts = known ?? (await ports.facts(agentId));
  if (!facts || facts.internal || (await othersCanWrite(ports, agentId))) return null;
  const botId = await ports.botOf(agentId, facts);
  if (botId) return ports.memory.forBot(botId);
  if (!ownedByTheOwner(ports, facts.owner) || !(await ancestorsAllow(ports, facts))) return null;
  return ports.memory;
}

/**
 * A Bot chat only the owner writes into. It may be given what the owner shares with all of their
 * Bots; chat channels, other computers' delegations and chats a guest reached may not.
 */
export async function isOwnersBotChat(
  ports: MemoryAccessPorts,
  agentId: string,
  known?: MemoryChatFacts,
): Promise<boolean> {
  const facts = known ?? (await ports.facts(agentId));
  if (!facts || facts.internal || !ownedByTheOwner(ports, facts.owner)) return false;
  if (await othersCanWrite(ports, agentId)) return false;
  return (await ports.botOf(agentId, facts)) !== null;
}
