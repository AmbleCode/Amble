import type { SongBotDocument } from "@getpaseo/protocol/song-bots";
import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import type { CoordinatorIdentity } from "./identity.js";

/** The role summary is the start of a bot's instructions, never the whole text. */
export const ROLE_SUMMARY_CHARS = 300;

export interface TeamAgent {
  agentId: string;
  labels: Record<string, string>;
  archived?: boolean;
  title?: string | null;
  status: string;
}

export interface TeamScheduleRow {
  id: string;
  name: string | null;
  cadence: string;
  status: StoredSchedule["status"];
  nextRunAt: string | null;
  lastRunAt: string | null;
  paused: boolean;
}

export interface TeamMemberRow {
  botId: string;
  name: string;
  role: string;
  /** The live agent behind this bot, or null when it has no live conversation on this computer. */
  agentId: string | null;
  status: string | null;
  defaultSpace: { id: string; name: string } | null;
  /** The bot may use the project's Space. A bot that does not cannot read or write its pages. */
  sharesProjectSpace: boolean;
  schedules: TeamScheduleRow[];
  /** A browser/computer binding is saved for this bot. Grants are read by the owner's settings. */
  computerBound: boolean;
}

export interface ProjectTeam {
  project: { id: string; name: string; space: { id: string; name: string } | null };
  coordinator: { dotId: string };
  memberCount: number;
  members: TeamMemberRow[];
}

function roleSummary(instructions: string): string {
  const flat = instructions.replace(/\s+/g, " ").trim();
  return flat.length <= ROLE_SUMMARY_CHARS ? flat : `${flat.slice(0, ROLE_SUMMARY_CHARS - 1)}…`;
}

function cadenceLabel(cadence: StoredSchedule["cadence"]): string {
  if (cadence.type === "cron")
    return cadence.timezone ? `${cadence.expression} (${cadence.timezone})` : cadence.expression;
  if (cadence.type === "every")
    return `every ${Math.max(1, Math.round(cadence.everyMs / 60_000))} min`;
  if (cadence.type === "atReset") return "when usage resets";
  return `once at ${cadence.at}`;
}

/**
 * The Coordinator's own project, its members and what the Coordinator needs to route work: role,
 * live status, Space sharing and schedules. It reads only the project the Coordinator coordinates.
 * It returns no credentials and never the full instructions of any bot.
 */
export function buildProjectTeam(input: {
  document: Pick<SongBotDocument, "bots" | "projects" | "spaces">;
  identity: CoordinatorIdentity;
  agents: readonly TeamAgent[];
  schedules: readonly StoredSchedule[];
}): ProjectTeam | null {
  const { document, identity } = input;
  const project = document.projects.find((row) => row.id === identity.projectId);
  if (!project) return null;
  const spaceName = (id: string | null | undefined) =>
    id ? (document.spaces.find((row) => row.id === id)?.name ?? null) : null;
  const projectSpaceName = spaceName(project.spaceId);
  const members: TeamMemberRow[] = [];
  for (const botId of project.dotIds) {
    if (botId === identity.dotId) continue;
    const bot = document.bots.find((row) => row.id === botId);
    if (!bot) continue;
    const agent = input.agents.find(
      (row) => !row.archived && readSongAgentDescriptor(row.labels)?.dotId === botId,
    );
    const authorized = bot.authorizedSpaceIds ?? (bot.spaceId ? [bot.spaceId] : []);
    const defaultName = spaceName(bot.spaceId);
    members.push({
      botId,
      name: bot.name,
      role: roleSummary(bot.instructions),
      agentId: agent?.agentId ?? null,
      status: agent?.status ?? null,
      defaultSpace: bot.spaceId && defaultName ? { id: bot.spaceId, name: defaultName } : null,
      sharesProjectSpace: Boolean(project.spaceId && authorized.includes(project.spaceId)),
      schedules: agent
        ? input.schedules
            .filter((row) => row.target.type === "agent" && row.target.agentId === agent.agentId)
            .map((row) => ({
              id: row.id,
              name: row.name,
              cadence: cadenceLabel(row.cadence),
              status: row.status,
              nextRunAt: row.nextRunAt,
              lastRunAt: row.lastRunAt,
              paused: row.status === "paused" || row.pausedAt !== null,
            }))
        : [],
      computerBound: Boolean(bot.computerBinding),
    });
  }
  return {
    project: {
      id: project.id,
      name: project.name,
      space:
        project.spaceId && projectSpaceName
          ? { id: project.spaceId, name: projectSpaceName }
          : null,
    },
    coordinator: { dotId: identity.dotId },
    memberCount: members.length,
    members,
  };
}
