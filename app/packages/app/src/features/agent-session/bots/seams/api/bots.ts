// Bots, read from the host's Bots document, with the device's pins and hidden list and what the
// app knows each Bot is doing. Per-Bot pause and notification level wait for the host to offer
// them; until then a Bot reads as not paused, telling the person about everything.
//
// Changes go to the host as a whole Bots document (`bot.bots save`), and the host checks them. A
// shared screen never writes what gives a Bot access on the host: those fields are stripped from
// everything a screen sends, and a copied Bot starts with none.
import type {
  Bot,
  BotActivity,
  BotActivityItem,
  BotAttentionPage,
  BotFields,
  BotHandoff,
  BotLifecycle,
  BotPage,
  BotResponse,
  CreateBotRequest,
  ListBotAttentionParams,
  ListBotsParams,
  StopBotHandoffRequest,
  UpdateBotResponse,
} from "../../upstream/base/mobile/src/api/generated/model";
import { ApiError, declined, fromHostError, notAvailable, outcomeUnknown } from "../errors";
import {
  currentSeamHost,
  hostChanged,
  requireHost,
  sendToHost,
  type SeamHost,
  type SeamNewBotFields,
} from "../host";
import { spendBotDeleteConfirmation, type BotDeleteConfirmation } from "../person";
import { principal } from "../principal";
import { orderBots } from "../order";
import { routineOwnerOf } from "../routine-rows";
import { readRoster, writeRoster, type Roster } from "../storage";
import { listRoutines } from "./routines";
import {
  botNotFound,
  changeBotsDocument,
  chatAgentOnHost,
  chatsOf,
  newId,
  page,
  readBotsDocument,
  type BotsDocument,
  type Bot as HostBot,
} from "./shared";
import { keepAsWritten } from "../../kit/strings/own-words";

/** The Bot fields that give it access on the host. Only Amble's own Bot settings change them. */
export const AUTHORITY_FIELDS = [
  "authorizedSpaceIds",
  "spaceId",
  "computerBinding",
  "profileBinding",
  "policy",
] as const;

/** `fields` without any authority field, whatever a screen put in it. */
export function stripAuthority<T extends object>(
  fields: T,
): Omit<T, (typeof AUTHORITY_FIELDS)[number]> {
  const copy = { ...fields } as Record<string, unknown>;
  for (const field of AUTHORITY_FIELDS) delete copy[field];
  return copy as Omit<T, (typeof AUTHORITY_FIELDS)[number]>;
}

/** A host Bot in the shared screens' shape. Authority fields stay on the host and are not read. */
export function toBot(bot: HostBot, document: Pick<BotsDocument, "chats">, roster: Roster): Bot {
  const { canManage } = principal();
  const lastChat = chatsOf(document, bot.id)[0];
  keepAsWritten(bot.name, bot.identity, bot.instructions);
  return {
    id: bot.id,
    name: bot.name,
    title: bot.identity ?? "",
    roleDescription: bot.instructions,
    avatarSeed: bot.id,
    visibility: "private",
    hidden: roster.hidden.includes(bot.id),
    pinned: roster.pinned.includes(bot.id),
    systemOwned: false,
    endpoint: null,
    hasAuth: false,
    hasCallbackToken: false,
    isolated: false,
    instructions: bot.instructions,
    canManage,
    mine: true,
    assignedToMe: true,
    lastConversationAt: lastChat ? new Date(lastChat.createdAt).toISOString() : null,
    builtIn: false,
    runsOnAmbleModel: false,
    keyFromAmble: false,
    isolationActive: false,
    isolationOffReason: null,
    ...(bot.modelBinding?.model
      ? { defaultModel: { model: bot.modelBinding.model, effort: null, source: "bot" } }
      : {}),
  };
}

export async function listBots(_organizationId: string, params?: ListBotsParams): Promise<BotPage> {
  const host = requireHost();
  const [{ document }, roster] = await Promise.all([readBotsDocument(host), readRoster()]);
  const bots = orderBots(
    document.bots.map((bot) => toBot(bot, document, roster)),
    roster.pinned,
    host.botOrder?.() ?? [],
  ).filter((bot) => (params?.hidden ? bot.hidden : !bot.hidden));
  const { items, nextCursor } = page(bots, params);
  return { bots: items, nextCursor };
}

export async function getBot(_organizationId: string, botId: string): Promise<BotResponse> {
  const [{ document }, roster] = await Promise.all([readBotsDocument(), readRoster()]);
  const bot = document.bots.find((row) => row.id === botId);
  if (!bot) throw botNotFound(botId);
  return { bot: toBot(bot, document, roster) };
}

/** Pause and notification level per Bot are not offered by hosts yet: not paused, notify all. */
export async function getBotLifecycle(
  _organizationId: string,
  botId: string,
): Promise<BotLifecycle> {
  const { document } = await readBotsDocument();
  if (!document.bots.some((row) => row.id === botId)) throw botNotFound(botId);
  return { botId, paused: false, pausedAt: null, notify: "all" };
}

/** How many finished chats Activity lists, newest first. */
const FINISHED_LIMIT = 25;

/**
 * What a Bot is doing and has finished: its chats, from the agents the app has loaded. Running ones
 * can be stopped; settled ones read Done, or Failed when the last run ended in an error.
 */
export async function getBotActivity(_organizationId: string, botId: string): Promise<BotActivity> {
  const { document } = await readBotsDocument();
  if (!document.bots.some((row) => row.id === botId)) throw botNotFound(botId);
  const agents = new Map((currentSeamHost()?.agents?.() ?? []).map((agent) => [agent.id, agent]));
  const inProgress: BotActivityItem[] = [];
  const completed: BotActivityItem[] = [];
  for (const chat of chatsOf(document, botId)) {
    const agent = chat.agentId ? agents.get(chat.agentId) : undefined;
    if (!agent || (!agent.running && agent.unsettled)) continue;
    const finished = agent.failed ? "failed" : "done";
    keepAsWritten(chat.title, agent.title, agent.lastMessage);
    (agent.running ? inProgress : completed).push({
      id: chat.draftId,
      kind: "handoff",
      title: chat.title || agent.title || "",
      detail: agent.lastMessage,
      status: agent.running ? "running" : finished,
      at: new Date(agent.updatedAt).toISOString(),
      channelId: chat.agentId,
      needsYou: false,
      stoppable: agent.running,
      cancellable: false,
    });
  }
  completed.sort((a, b) => b.at.localeCompare(a.at));
  return {
    inProgress,
    scheduled: await scheduledRoutines(botId),
    onDemand: [],
    completed: completed.slice(0, FINISHED_LIMIT),
  };
}

/**
 * The Bot's routines, lined up under Activity's Recurring. Only schedules are listed: a goal or a
 * tracked page has its own owner and place. A computer that cannot list schedules shows none, and
 * never hides what is running.
 */
async function scheduledRoutines(botId: string): Promise<BotActivityItem[]> {
  try {
    const { routines } = await listRoutines("", { botId });
    return routines
      .filter((routine) => routineOwnerOf(routine.id) === "schedule")
      .map((routine) => ({
        id: `routine:${routine.id}`,
        kind: "routine" as const,
        title: routine.title || routine.instruction,
        detail: routine.schedule,
        status: routine.enabled ? "scheduled" : "paused",
        at: routine.nextRunAt || routine.createdAt,
        channelId: null,
        needsYou: false,
        stoppable: false,
        cancellable: false,
      }));
  } catch {
    return [];
  }
}

/** Hand-off between Bots is set where the Coordinator is, not per Bot here. */
export async function getBotHandoff(_organizationId: string, _botId: string): Promise<BotHandoff> {
  return { enabled: false, canGrant: false, reachable: [], grantable: false };
}

/** Attention per Bot comes from Needs you (`seams/api/attention.ts`); this list is empty. */
export async function listBotAttention(
  _organizationId: string,
  _personId: string,
  _params?: ListBotAttentionParams,
): Promise<BotAttentionPage> {
  return { attention: [], lastPingId: null, nextCursor: null };
}

async function botResponse(document: BotsDocument, botId: string): Promise<BotResponse> {
  const bot = document.bots.find((row) => row.id === botId);
  if (!bot) throw botNotFound(botId);
  return { bot: toBot(bot, document, await readRoster()) };
}

/** What a screen may set on a Bot that Amble keeps: its name, title line and instructions. */
function editsOf(fields: Partial<BotFields>): Partial<HostBot> {
  if (fields.endpoint || fields.auth) throw notAvailable("A Bot that runs somewhere else");
  if (fields.isolated) throw notAvailable("An isolated Bot");
  if (fields.defaultModel !== undefined) {
    throw notAvailable("Choosing a Bot's model here (use Amble's model picker)");
  }
  const edits: Partial<HostBot> = {};
  if (typeof fields.name === "string") edits.name = fields.name.trim();
  if (typeof fields.title === "string") edits.identity = fields.title.trim();
  const instructions = fields.instructions ?? fields.roleDescription;
  if (typeof instructions === "string") edits.instructions = instructions.trim();
  return edits;
}

/**
 * A new Bot with the name, title line, instructions and look given; it has no access to anything. When
 * the frame started the Bot as New Bot opened, that Bot is named instead and no second one is made,
 * and only that way can the computer picked in New Bot be saved on it.
 */
export async function createBot(
  _organizationId: string,
  request: CreateBotRequest & { mascot?: string; runsOn?: string },
): Promise<BotResponse> {
  if (request.harness) throw notAvailable("A Bot built on another framework");
  const { identity, ...edits } = editsOf(
    stripAuthority({ ...request, roleDescription: undefined }),
  );
  // A Bot always starts with something to act on: the instructions typed, else what it does, else
  // a plain line naming it.
  edits.instructions ||=
    request.roleDescription?.trim() ||
    `You are ${edits.name ?? ""}. Help the people you work with on whatever they bring you, clearly and briefly.`;
  const host = currentSeamHost();
  if (host?.nameNewBot) {
    return nameStartedBot(host.nameNewBot, {
      name: edits.name ?? "",
      title: identity ?? "",
      instructions: edits.instructions ?? "",
      ...(request.mascot ? { mascot: request.mascot } : {}),
      ...(request.runsOn ? { runsOn: request.runsOn } : {}),
    });
  }
  const bot: HostBot = {
    id: newId(),
    name: edits.name ?? "",
    instructions: edits.instructions ?? "",
    spaceId: null,
    ...(identity ? { identity } : {}),
    ...(request.mascot ? { mascot: request.mascot } : {}),
  };
  const document = await changeBotsDocument((current) => ({
    ...current,
    bots: [...current.bots, bot],
  }));
  return botResponse(document, bot.id);
}

/** Names the Bot New Bot started with what the person typed; nothing else about it is sent. */
async function nameStartedBot(
  name: NonNullable<SeamHost["nameNewBot"]>,
  fields: SeamNewBotFields,
): Promise<BotResponse> {
  const named = await name(fields);
  const bot: HostBot = {
    id: named.id,
    name: named.name,
    instructions: named.instructions,
    spaceId: null,
    ...(named.title ? { identity: named.title } : {}),
    ...(named.mascot ? { mascot: named.mascot } : {}),
  };
  return { bot: toBot(bot, { chats: [] }, await readRoster()) };
}

/**
 * Saves a Bot's name, title line and instructions. Everything else on the row stays as the host
 * has it; authority fields a screen sends are stripped before anything is saved.
 */
export async function updateBot(
  _organizationId: string,
  botId: string,
  request: BotFields,
): Promise<UpdateBotResponse> {
  const edits = editsOf(stripAuthority({ ...request, computer: undefined }));
  const document = await changeBotsDocument((current) => {
    if (!current.bots.some((row) => row.id === botId)) throw botNotFound(botId);
    return {
      ...current,
      bots: current.bots.map((row) => (row.id === botId ? { ...row, ...edits } : row)),
    };
  });
  return botResponse(document, botId);
}

/**
 * A copy of a Bot: its name, title line, instructions, look and model. It gets no Space, computer,
 * profile or capability settings: the person gives it those in its own settings.
 */
export async function duplicateBot(_organizationId: string, botId: string): Promise<BotResponse> {
  const id = newId();
  const document = await changeBotsDocument((current) => {
    const source = current.bots.find((row) => row.id === botId);
    if (!source) throw botNotFound(botId);
    const { composerDraftId: _draft, ...rest } = stripAuthority(source);
    const copy: HostBot = {
      ...rest,
      id,
      name: `${source.name} (copy)`.slice(0, 160),
      spaceId: null,
    };
    return { ...current, bots: [...current.bots, copy] };
  });
  return botResponse(document, id);
}

/**
 * Deletes a Bot through Amble's own Delete bot, which revokes its Space grants and removes its
 * schedules on every computer first. `confirmation` is the person's yes to Amble's own Delete bot
 * question for this Bot on this computer (`seams/bindings/bots` asks it); without it nothing is
 * deleted.
 */
export async function deleteBot(
  _organizationId: string,
  botId: string,
  confirmation: BotDeleteConfirmation | null,
): Promise<void> {
  const host = requireHost();
  if (!host.removeBot) throw notAvailable("Deleting a Bot from this screen");
  spendBotDeleteConfirmation(confirmation, host, botId);
  const { document } = await readBotsDocument(host);
  if (!document.bots.some((row) => row.id === botId)) throw botNotFound(botId);
  if (currentSeamHost() !== host) throw hostChanged();
  try {
    await host.removeBot.remove(botId);
  } catch (error) {
    const refusal = fromHostError(error);
    if (refusal.code) throw refusal;
    throw outcomeUnknown("BOTS_REMOVE_OUTCOME_UNKNOWN");
  }
}

const ROSTER_LIMIT = 64;

/** Pins or hides a Bot on this device only. */
async function setOnRoster(
  botId: string,
  list: "pinned" | "hidden",
  on: boolean,
): Promise<BotResponse> {
  const { document } = await readBotsDocument();
  if (!document.bots.some((row) => row.id === botId)) throw botNotFound(botId);
  const roster = await readRoster();
  const ids = roster[list].filter((id) => id !== botId);
  if (on) ids.push(botId);
  if (ids.length > ROSTER_LIMIT) {
    throw new ApiError(`At most ${ROSTER_LIMIT} Bots can be ${list}.`, 400, "BOTS_ROSTER_FULL");
  }
  try {
    await writeRoster({ ...roster, [list]: ids });
  } catch {
    throw new ApiError("This device could not save that.", 500, "BOTS_ROSTER_UNSAVED");
  }
  return botResponse(document, botId);
}

export const pinBot = (_organizationId: string, botId: string) =>
  setOnRoster(botId, "pinned", true);
export const unpinBot = (_organizationId: string, botId: string) =>
  setOnRoster(botId, "pinned", false);
export const hideBot = (_organizationId: string, botId: string) =>
  setOnRoster(botId, "hidden", true);
export const unhideBot = (_organizationId: string, botId: string) =>
  setOnRoster(botId, "hidden", false);

/** Stops work running in one of a Bot's chats: the chat's agent is cancelled on its computer. */
export async function stopBotHandoff(
  _organizationId: string,
  botId: string,
  request: StopBotHandoffRequest,
): Promise<void> {
  const host = requireHost();
  const { document } = await readBotsDocument(host);
  const chat = chatsOf(document, botId).find((row) => row.draftId === request.handoffId);
  if (!chat) throw new ApiError("This work is not in the Bot's chats.", 404, "BOT_WORK_NOT_FOUND");
  const agentId = chatAgentOnHost(chat, host);
  await sendToHost("AGENT_STOP_OUTCOME_UNKNOWN", (client) => client.cancelAgent(agentId), host);
}

// Pausing one Bot waits for hosts to offer it. It is never the computer-wide pause, which would
// stop every Bot.
export const pauseBot = declined("Pausing one Bot");
export const resumeBot = declined("Pausing one Bot");
export const resetBot = declined("Resetting a Bot");
export const testBotConnection = declined("A Bot that runs somewhere else");
export const issueBotCallbackToken = declined("A Bot that runs somewhere else");
export const revokeBotCallbackToken = declined("A Bot that runs somewhere else");
export const removeBotKey = declined("A Bot that runs somewhere else");
export const reportBotDecline = declined("Reporting a Bot's decline");
