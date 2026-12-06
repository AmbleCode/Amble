import { IMPORTED_CHAT_ID_PREFIX } from "@getpaseo/protocol/bots-compat-aliases";
import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import type { DotsData } from "../model";

export interface DiscoveredBotsAgent {
  serverId: string;
  agentId: string;
  workspaceId: string;
  labels: Record<string, string>;
  provider: string;
  model: string | null;
}

const IMPORTED_PREFIX = IMPORTED_CHAT_ID_PREFIX;

/**
 * One imported chat per agent. Older builds named an imported chat after how many chats the device
 * already had, so two devices that imported the same agent made two rows with different ids, and the
 * sync kept both. Rows that repeat an earlier imported chat's computer and agent are dropped; only
 * imported rows are touched, so a chat the person made for the same agent is never removed.
 */
function withoutRepeatedImports(chats: DotsData["chats"]): DotsData["chats"] {
  const seen = new Set<string>();
  const kept = chats.filter((chat) => {
    if (!chat.draftId.startsWith(IMPORTED_PREFIX) || !chat.serverId || !chat.agentId) return true;
    const key = JSON.stringify([chat.serverId, chat.agentId]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return kept.length === chats.length ? chats : kept;
}

/** Copy descriptive metadata and exact links only; retain every local edit and selection. */
export function reconcileHostBotsAgents(
  data: DotsData,
  agents: readonly DiscoveredBotsAgent[],
): DotsData {
  const dots = [...data.dots];
  const chats = [...withoutRepeatedImports(data.chats)];
  const imports = [...(data.hostBotImports ?? [])];
  const knownImports = new Set(imports);
  const knownChats = new Set(chats.map((chat) => JSON.stringify([chat.serverId, chat.agentId])));
  const knownDots = new Set(dots.map((dot) => dot.id));
  const draftIds = new Set(chats.map((chat) => chat.draftId));
  for (const agent of agents) {
    const descriptor = readBotAgentDescriptor(agent.labels);
    const key = JSON.stringify([agent.serverId, agent.agentId]);
    if (!descriptor || key.length > 512 || knownImports.has(key) || knownChats.has(key)) continue;
    if (chats.length >= 512 || imports.length >= 512) continue;
    const existing = knownDots.has(descriptor.dotId);
    if (!existing && dots.length >= 64) continue;
    // The id comes from the agent alone, so every device names the same chat the same way and the
    // sync sees one row. A counter only breaks a clash with an unrelated chat that took the name.
    let suffix = 0;
    let draftId = `${IMPORTED_PREFIX}${agent.agentId.slice(0, 64)}`;
    while (draftIds.has(draftId))
      draftId = `${IMPORTED_PREFIX}${++suffix}-${agent.agentId.slice(0, 64)}`;
    if (!existing) {
      dots.push({
        id: descriptor.dotId,
        name: descriptor.name,
        instructions: descriptor.instructions,
        spaceId: null,
        authorizedSpaceIds: [],
        ...(agent.model
          ? {
              modelBinding: {
                serverId: agent.serverId,
                provider: agent.provider,
                model: agent.model,
              },
            }
          : {}),
      });
      knownDots.add(descriptor.dotId);
    }
    chats.push({
      draftId,
      dotId: descriptor.dotId,
      pageId: null,
      title: descriptor.name,
      createdAt: descriptor.createdAt,
      serverId: agent.serverId,
      workspaceId: agent.workspaceId,
      agentId: agent.agentId,
    });
    imports.push(key);
    knownImports.add(key);
    knownChats.add(key);
    draftIds.add(draftId);
  }
  const unchanged =
    chats.length === data.chats.length && imports.length === (data.hostBotImports ?? []).length;
  return unchanged
    ? data
    : {
        ...data,
        dots: dots.length === data.dots.length ? data.dots : dots,
        chats,
        hostBotImports: imports,
      };
}
