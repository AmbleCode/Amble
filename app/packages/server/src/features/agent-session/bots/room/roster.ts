import type { SongBotDocument } from "@getpaseo/protocol/song-bots";
import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";
import { COORDINATOR_DOT_PREFIX } from "../bot-escalation/index.js";

/**
 * Who is in a Project room, decided on the host from the Owner's Bots document and the agents'
 * own labels. Nothing here comes from a request, a prompt or a tool argument, and membership is
 * only a grouping: it adds no grant to any Bot (ADR-0118).
 */

/** Most conversations read for one Bot (its newest). A Bot normally has one canonical agent. */
export const ROOM_AGENTS_PER_BOT = 3;
/** Most Bots read for one room. */
export const ROOM_MEMBERS_MAX = 24;

export interface RoomAgentRecord {
  agentId: string;
  labels: Record<string, string>;
  archived?: boolean;
}

type DocumentView = Pick<SongBotDocument, "bots" | "projects" | "chats">;

export interface RoomMember {
  botId: string;
  name: string;
  role: "coordinator" | "member";
  /** Live, unarchived conversations of this Bot that belong to it (its own agent first, then linked chats newest first). */
  agentIds: string[];
}

export interface Room {
  projectId: string;
  members: RoomMember[];
  /** The room has more Bots than the host reads. */
  membersLimited: boolean;
}

export const coordinatorDotId = (projectId: string) =>
  `${COORDINATOR_DOT_PREFIX}${projectId}`.slice(0, 120);

function botName(document: DocumentView, botId: string): string {
  return document.bots.find((bot) => bot.id === botId)?.name.trim() || "Bot";
}

/**
 * The Bots of one project (the Coordinator first) with each Bot's own conversations. An agent
 * counts for a Bot only when the Bots document links it and, if the agent carries a Bots
 * descriptor, the descriptor names the same Bot: an agent whose label says another Bot is skipped,
 * so a mislinked chat can never put another Bot's messages in a room.
 */
export function resolveRoom(
  document: DocumentView,
  agents: readonly RoomAgentRecord[],
  projectId: string,
): Room | null {
  const project = document.projects.find((row) => row.id === projectId);
  if (!project) return null;
  const coordinator = coordinatorDotId(project.id);
  const ordered = [coordinator, ...project.dotIds].filter(
    (id, index, all) => all.indexOf(id) === index && document.bots.some((bot) => bot.id === id),
  );
  const membersLimited = ordered.length > ROOM_MEMBERS_MAX;
  const live = new Map(agents.filter((agent) => !agent.archived).map((a) => [a.agentId, a]));
  const members: RoomMember[] = [];
  for (const botId of ordered.slice(0, ROOM_MEMBERS_MAX)) {
    const linked = document.chats
      .filter((chat) => chat.dotId === botId && chat.agentId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((chat) => chat.agentId as string);
    const labelled = agents
      .filter((agent) => !agent.archived && readSongAgentDescriptor(agent.labels)?.dotId === botId)
      .map((agent) => agent.agentId);
    const agentIds: string[] = [];
    // The Bot's own labelled agent comes first, then conversations the Bots document links to it.
    for (const agentId of [...labelled, ...linked]) {
      if (agentIds.includes(agentId)) continue;
      const record = live.get(agentId);
      if (!record) continue;
      const owner = readSongAgentDescriptor(record.labels)?.dotId;
      if (owner !== undefined && owner !== botId) continue;
      agentIds.push(agentId);
      if (agentIds.length >= ROOM_AGENTS_PER_BOT) break;
    }
    members.push({
      botId,
      name: botName(document, botId),
      role: botId === coordinator ? "coordinator" : "member",
      agentIds,
    });
  }
  return { projectId, members, membersLimited };
}

/** Rooms (project ids) that hold this Bot, the Coordinator of a project counting as in it. */
export function roomsOfBot(document: DocumentView, botId: string): string[] {
  return document.projects
    .filter((project) => coordinatorDotId(project.id) === botId || project.dotIds.includes(botId))
    .map((project) => project.id);
}
