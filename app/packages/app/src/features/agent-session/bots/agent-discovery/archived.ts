import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";
import { removeDot } from "../actions";
import type { Dot, DotsData } from "../model";
import { coordinatedProject } from "../project-board/model";

/** For each computer whose Bots document is current: the ids of the Bots it keeps. */
export type ListedBots = ReadonlyMap<string, ReadonlySet<string>>;

export interface ArchivedBotCandidate {
  dotId: string;
  /** Empty for a Bot with no saved chat, which only its computer's history can speak for. */
  chats: Array<{ draftId: string; serverId: string; agentId: string }>;
}

/**
 * Bots that may be only this device's leftover copy: no computer lists them, and each computer they
 * or their chats name has been read. They are removable once their conversations are all archived. A
 * Bot with an unsent task, a project role, or a chat already archived from here (so it was archived
 * on purpose) is left alone, as is a restored Bot or one with no chat that the person moved.
 * `claimed` names the computer that speaks for a Bot's row; it must have been read too, because
 * removing a row there also removes it from that computer.
 */
export function archivedBotCandidates(
  data: DotsData,
  listed: ListedBots,
  claimed: (dotId: string) => string | null = () => null,
): ArchivedBotCandidate[] {
  const kept = new Set<string>();
  for (const ids of listed.values()) for (const id of ids) kept.add(id);
  const restored = new Set(data.keptDotIds);
  return data.dots.flatMap((dot) => {
    if (kept.has(dot.id) || restored.has(dot.id)) return [];
    if (data.tasks[dot.id]?.trim() || coordinatedProject(data, dot.id)) return [];
    if (namedComputers(dot, claimed(dot.id)).some((serverId) => !listed.has(serverId))) return [];
    const chats = removableChats(data, dot.id, listed);
    if (!chats || (!chats.length && data.runsOn?.[dot.id])) return [];
    return [{ dotId: dot.id, chats }];
  });
}

/** The computers that speak for a Bot: the one it names and the one holding its row. */
function namedComputers(dot: Dot, claimed: string | null): string[] {
  const home =
    dot.computerBinding?.serverId ??
    dot.modelBinding?.serverId ??
    dot.profileBinding?.serverId ??
    null;
  return [home, claimed].filter((serverId): serverId is string => !!serverId);
}

/** A Bot's saved chats, or null when one of them keeps it. */
function removableChats(
  data: DotsData,
  dotId: string,
  listed: ListedBots,
): ArchivedBotCandidate["chats"] | null {
  const chats: ArchivedBotCandidate["chats"] = [];
  for (const chat of data.chats) {
    if (chat.dotId !== dotId) continue;
    const { draftId, serverId, agentId, archivedAt } = chat;
    if (archivedAt || !serverId || !agentId || !listed.has(serverId)) return null;
    chats.push({ draftId, serverId, agentId });
  }
  return chats;
}

/**
 * Adds a computer's conversations to what is known about each Bot: true while every conversation
 * seen for it is archived. A Bot with no conversation stays unknown and is never removed.
 */
export function noteBotConversations(
  archived: Map<string, boolean>,
  agents: Iterable<{ labels: Record<string, string>; archivedAt?: string | null }>,
): void {
  for (const agent of agents) {
    const dotId = readSongAgentDescriptor(agent.labels)?.dotId;
    if (dotId) archived.set(dotId, (archived.get(dotId) ?? true) && !!agent.archivedAt);
  }
}

/**
 * Removes one archived Bot as the person would, so Memories & research can restore it. Its chats are
 * marked archived, which also keeps a restored Bot from being removed again.
 */
export function removeArchivedBot(
  data: DotsData,
  candidate: ArchivedBotCandidate,
  at: number,
): DotsData {
  const archived = new Set(candidate.chats.map((chat) => chat.draftId));
  return removeDot(
    {
      ...data,
      chats: data.chats.map((chat) =>
        archived.has(chat.draftId) ? Object.assign({}, chat, { archivedAt: at }) : chat,
      ),
    },
    candidate.dotId,
  );
}
