// Bots, read from the host's Bots document, with the device's pins and hidden list and what the
// app knows each Bot is doing. Per-Bot pause and notification level wait for the host to offer
// them; until then a Bot reads as not paused, telling the person about everything.
import type {
  Bot,
  BotActivity,
  BotActivityItem,
  BotAttentionPage,
  BotHandoff,
  BotLifecycle,
  BotPage,
  BotResponse,
  ListBotAttentionParams,
  ListBotsParams,
} from "../../upstream/base/mobile/src/api/generated/model";
import { currentSeamHost } from "../host";
import { principal } from "../principal";
import { readRoster, type Roster } from "../storage";
import {
  botNotFound,
  chatsOf,
  page,
  readBotsDocument,
  type BotsDocument,
  type SongBot,
} from "./shared";

/** A host Bot in the shared screens' shape. Authority fields stay on the host and are not read. */
export function toBot(bot: SongBot, document: BotsDocument, roster: Roster): Bot {
  const { canManage } = principal();
  const lastChat = chatsOf(document, bot.id)[0];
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
  const [{ document }, roster] = await Promise.all([readBotsDocument(), readRoster()]);
  const bots = document.bots
    .map((bot) => toBot(bot, document, roster))
    .filter((bot) => (params?.hidden ? bot.hidden : !bot.hidden));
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

/** What a Bot is doing: its chats whose agents are running, from the agents the app has loaded. */
export async function getBotActivity(_organizationId: string, botId: string): Promise<BotActivity> {
  const { document } = await readBotsDocument();
  if (!document.bots.some((row) => row.id === botId)) throw botNotFound(botId);
  const agents = new Map((currentSeamHost()?.agents?.() ?? []).map((agent) => [agent.id, agent]));
  const inProgress: BotActivityItem[] = [];
  for (const chat of chatsOf(document, botId)) {
    const agent = chat.agentId ? agents.get(chat.agentId) : undefined;
    if (!agent?.running) continue;
    inProgress.push({
      id: chat.draftId,
      kind: "handoff",
      title: chat.title || agent.title || "",
      detail: agent.lastMessage,
      status: "running",
      at: new Date(agent.updatedAt).toISOString(),
      channelId: chat.agentId,
      needsYou: false,
      stoppable: true,
      cancellable: false,
    });
  }
  return { inProgress, scheduled: [], onDemand: [], completed: [] };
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
