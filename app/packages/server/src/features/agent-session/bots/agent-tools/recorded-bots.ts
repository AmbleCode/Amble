import type { BotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import { BotAgentDescriptorSchema, readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import type { BotDocument } from "@getpaseo/protocol/bots";
import { COORDINATOR_DOT_PREFIX } from "../bot-escalation/index.js";
import { botConversations, type SpaceAccessFollowPorts } from "./space-access-follow.js";

/**
 * Only `create_bot` writes the Bot descriptor label. A Bot made in the app has none: the host knows
 * its chats from this computer's runtime enrollment and the chats the owner made for it in the Bots
 * document. Neither can be written by an agent, so agent tools treat those chats as that Bot.
 * Project Coordinators have their own identity (`../coordinator`) and are not included.
 */
export async function readRecordedBots(
  ports: Pick<SpaceAccessFollowPorts, "serverId" | "enrollments" | "document">,
): Promise<Map<string, BotAgentDescriptor>> {
  const document: BotDocument = await ports.document();
  const found = new Map<string, BotAgentDescriptor>();
  for (const [agentId, dotId] of await botConversations(ports, document)) {
    if (dotId.startsWith(COORDINATOR_DOT_PREFIX)) continue;
    const row = document.bots.find((bot) => bot.id === dotId);
    if (!row) continue;
    const descriptor = BotAgentDescriptorSchema.safeParse({
      version: 1,
      dotId,
      name: row.name.slice(0, 160),
      instructions: (row.instructions || row.name).slice(0, 16000),
      createdAt: 0,
    });
    if (descriptor.success) found.set(agentId, descriptor.data);
  }
  return found;
}

/**
 * Lists labelled agents first, so a caller that wants one entry per Bot keeps the labelled one.
 * `recorded` marks an agent known only from the host's records.
 */
export function withRecordedBots<Agent extends { agentId: string; labels: Record<string, string> }>(
  agents: Agent[],
  recorded: ReadonlyMap<string, BotAgentDescriptor>,
): Array<Agent & { recorded?: BotAgentDescriptor }> {
  const labelled: Array<Agent & { recorded?: BotAgentDescriptor }> = [];
  const rest: typeof labelled = [];
  for (const agent of agents) {
    const known = readBotAgentDescriptor(agent.labels) ? undefined : recorded.get(agent.agentId);
    if (known) rest.push({ ...agent, recorded: known });
    else labelled.push(agent);
  }
  return [...labelled, ...rest];
}
