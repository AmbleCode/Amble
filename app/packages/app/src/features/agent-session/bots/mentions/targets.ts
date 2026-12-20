/** Who a chat composer can tag: this device's Bots, then the current chat's workers. */
import type { DotsData } from "../model";
import type { TagTarget } from "./tags";

export interface TagAgent {
  id: string;
  title?: string | null;
  parentAgentId?: string | null;
  archivedAt?: unknown;
}

/** Where the message is being written. A new chat's `agentId` is its draft id. */
export interface TagSource {
  serverId: string;
  agentId: string;
}

function chatOfBot(data: DotsData, botId: string) {
  // Hermes has no `toSorted`; filter already returns a fresh array to sort in place.
  return data.chats
    .filter((chat) => chat.dotId === botId && chat.serverId && chat.agentId && !chat.archivedAt)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
}

/** The Bot whose chat or new-chat draft this composer is, if any. */
export function botOfSource(data: DotsData, source: TagSource) {
  const chat = data.chats.find(
    (entry) =>
      entry.draftId === source.agentId ||
      (entry.agentId === source.agentId && entry.serverId === source.serverId),
  );
  return data.dots.find((dot) => dot.id === chat?.dotId || dot.composerDraftId === source.agentId);
}

export function tagTargets(
  data: DotsData | null,
  agents: Iterable<TagAgent>,
  source: TagSource,
): TagTarget[] {
  const targets: TagTarget[] = [];
  // A Bot's own composer never tags itself; the name stays ordinary text there.
  const own = data ? botOfSource(data, source)?.id : undefined;
  const taken = new Set<string>();
  for (const bot of data?.dots ?? []) {
    if (bot.id === own || !bot.name.trim()) continue;
    const chat = chatOfBot(data!, bot.id);
    if (chat) taken.add(`${chat.serverId}:${chat.agentId}`);
    targets.push({
      key: `bot:${bot.id}`,
      name: bot.name.trim(),
      kind: "bot",
      botId: bot.id,
      ...(bot.mascot ? { mascot: bot.mascot } : {}),
      serverId: chat?.serverId ?? null,
      agentId: chat?.agentId ?? null,
    });
  }
  for (const agent of agents) {
    const name = agent.title?.trim();
    if (!name || agent.parentAgentId !== source.agentId || agent.archivedAt) continue;
    if (taken.has(`${source.serverId}:${agent.id}`)) continue;
    targets.push({
      key: `worker:${agent.id}`,
      name,
      kind: "worker",
      serverId: source.serverId,
      agentId: agent.id,
    });
  }
  return targets;
}
