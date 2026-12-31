// Creating a Bot, or a whole team, from a shared file. The team file's shape follows paseo-bots
// (MIT, Copyright (c) 2026 Ondrej Rehacek, commit cb48d0c, shared/bot.ts; full notice:
// legal/licenses/paseo-bots-MIT.txt). Modified by Amble: a file only ever writes a Bot's words and
// look. Schedules, skills, connections, memories and tool settings in it are not applied.
import { z } from "zod";
import {
  BOT_IMPORT_MAX_BYTES,
  BotImportPackageSchema,
  type BotImportPackage,
} from "@getpaseo/protocol/bot-import";
import { addBotsProject, addDot, assignProjectBot, editBotsProject } from "../actions";
import type { DotsData } from "../model";
import { redactSecrets } from "../roster-menu/export-bot";
import { PLAYBOOK_LIMIT, PlaybookSchema, type BotExtras, type Playbook } from "./model";
import { botNames, numberedName } from "./presets";

export const TEAM_FILE_SCHEMA = "amble.team-package/1";
export const BOT_FILE_MAX_BYTES = BOT_IMPORT_MAX_BYTES;

const TeamBotSchema = z.strictObject({
  name: z.string().min(1).max(160),
  instructions: z.string().max(16_000),
  identity: z.string().max(2_000).optional(),
  mascot: z.string().min(1).max(200).optional(),
  playbooks: z.array(PlaybookSchema).max(PLAYBOOK_LIMIT).optional(),
});
const TeamFileSchema = z.strictObject({
  schema: z.literal(TEAM_FILE_SCHEMA),
  team: z.strictObject({
    name: z.string().max(160),
    instructions: z.string().max(8000).optional(),
  }),
  bots: z.array(TeamBotSchema).min(1).max(64),
});

export interface FileBot {
  name: string;
  instructions: string;
  identity?: string;
  mascot?: string;
  playbooks?: Playbook[];
}

export interface BotFile {
  team?: { name: string; instructions?: string };
  bots: FileBot[];
  /** What the file lists that creating from it leaves for the person to set up. */
  left: { schedules: number; skills: number; connections: number; memories: number };
}

/** A Bot or team file, or null when the text is neither. */
export function parseBotFile(text: string): BotFile | null {
  if (new TextEncoder().encode(text).length > BOT_FILE_MAX_BYTES) return null;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const team = TeamFileSchema.safeParse(json);
  if (team.success) {
    return {
      team: team.data.team,
      bots: team.data.bots,
      left: { schedules: 0, skills: 0, connections: 0, memories: 0 },
    };
  }
  const single = BotImportPackageSchema.safeParse(json);
  return single.success ? fromBotPackage(single.data) : null;
}

function fromBotPackage(pkg: BotImportPackage): BotFile {
  const { bot, schedules, skills } = pkg;
  const later = pkg.schema === "amble.bot-package/2" ? pkg : null;
  const connections =
    pkg.schema === "amble.bot-package/1" ? pkg.connections : pkg.toolSettings?.connections;
  return {
    bots: [
      {
        name: bot.name,
        instructions: bot.instructions ?? "",
        ...(bot.identity ? { identity: bot.identity } : {}),
        ...(bot.mascot ? { mascot: bot.mascot } : {}),
      },
    ],
    left: {
      schedules: schedules?.length ?? 0,
      skills: skills?.length ?? 0,
      connections: connections?.length ?? 0,
      memories: later?.memory?.length ?? 0,
    },
  };
}

/**
 * The Bots, and the team they arrive as, added to the document. Throws when they would not fit, so
 * nothing is half added.
 */
export function addFromBotFile(
  data: DotsData,
  file: BotFile,
  createId: () => string,
): { data: DotsData; botIds: string[]; projectId: string | null; bots: FileBot[] } {
  if (data.dots.length + file.bots.length > 64) throw new Error("BOT_LIMIT");
  let next = data;
  const botIds: string[] = [];
  for (const bot of file.bots) {
    const id = createId();
    botIds.push(id);
    next = addDot(next, id, {
      name: numberedName(bot.name.trim() || "Bot", botNames(next)),
      instructions: bot.instructions,
      mascot: bot.mascot,
    });
    if (bot.identity) {
      next = {
        ...next,
        dots: next.dots.map((dot) => (dot.id === id ? { ...dot, identity: bot.identity } : dot)),
      };
    }
  }
  let projectId: string | null = null;
  if (file.team) {
    projectId = createId();
    next = editBotsProject(addBotsProject(next, projectId), projectId, { name: file.team.name });
    for (const botId of botIds) next = assignProjectBot(next, projectId, botId, true);
  }
  return { data: next, botIds, projectId, bots: file.bots };
}

/** The playbooks and team instructions that arrived with a file. */
export function addBotFileExtras(
  extras: BotExtras,
  file: BotFile,
  added: { botIds: string[]; projectId: string | null },
): BotExtras {
  const playbooks = { ...extras.playbooks };
  added.botIds.forEach((botId, index) => {
    const list = file.bots[index]?.playbooks;
    if (list?.length) playbooks[botId] = list;
  });
  const instructions = file.team?.instructions;
  return {
    ...extras,
    playbooks,
    teamInstructions:
      added.projectId && instructions
        ? { ...extras.teamInstructions, [added.projectId]: instructions }
        : extras.teamInstructions,
  };
}

/** A team as one file: who is on it and how each works. No computers, chats, access or secrets. */
export function teamFile(data: DotsData, extras: BotExtras, projectId: string): string | null {
  const project = data.projects?.find((entry) => entry.id === projectId);
  if (!project) return null;
  const bots = project.dotIds.flatMap((id) => {
    const dot = data.dots.find((entry) => entry.id === id);
    if (!dot) return [];
    const playbooks = (extras.playbooks[id] ?? []).map((playbook) => ({
      id: playbook.id,
      name: redactSecrets(playbook.name).slice(0, 80),
      triggers: playbook.triggers,
      steps: redactSecrets(playbook.steps).slice(0, 8000),
    }));
    return [
      {
        name: redactSecrets(dot.name.trim() || "Bot").slice(0, 160),
        instructions: redactSecrets(dot.instructions).slice(0, 16_000),
        ...(dot.identity ? { identity: redactSecrets(dot.identity).slice(0, 2000) } : {}),
        ...(dot.mascot ? { mascot: dot.mascot } : {}),
        ...(playbooks.length ? { playbooks } : {}),
      },
    ];
  });
  if (bots.length === 0) return null;
  const instructions = extras.teamInstructions[projectId]?.trim();
  return JSON.stringify(
    {
      schema: TEAM_FILE_SCHEMA,
      team: {
        name: redactSecrets(project.name).slice(0, 160),
        ...(instructions ? { instructions: redactSecrets(instructions).slice(0, 8000) } : {}),
      },
      bots,
    },
    null,
    2,
  );
}
