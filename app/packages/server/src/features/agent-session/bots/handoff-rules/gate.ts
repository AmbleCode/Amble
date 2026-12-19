import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import type { BotHandoffRule } from "@getpaseo/protocol/bot-handoff-rules";
import type { BotHandoffRules } from "./service.js";

export interface BotHandoffGateAgent {
  agentId: string;
  labels: Record<string, unknown>;
}

export interface BotHandoffGatePorts {
  /** Throws when the saved rules cannot be read. */
  rules(): Promise<BotHandoffRules>;
  /** Every agent on this computer, archived ones included. */
  agents(): Promise<readonly BotHandoffGateAgent[]>;
  /** Every Bot id this conversation stands for: label, document link, enrollment, Coordinator. */
  botIds(agent: BotHandoffGateAgent): Promise<readonly string[]>;
}

/** May the caller send work to this agent? */
export type BotHandoffGate = (targetAgentId: string) => Promise<boolean>;

const LINEAGE_MAX = 16;
const NO_ONE: BotHandoffRule = { mode: "none", botIds: [] };

/**
 * The gate for one caller, or null when nothing narrows it (today's behaviour). A helper agent of a
 * Bot is under that Bot's rule, so a rule cannot be stepped around by creating a helper. Every
 * unreadable part refuses: a damaged rules file blocks every Bot.
 */
export async function botHandoffGate(
  ports: BotHandoffGatePorts,
  callerAgentId: string,
): Promise<BotHandoffGate | null> {
  let rules: BotHandoffRules | null;
  try {
    rules = await ports.rules();
  } catch {
    rules = null;
  }
  if (rules && Object.keys(rules).length === 0) return null;

  const agents = new Map((await ports.agents()).map((agent) => [agent.agentId, agent]));
  /** The agent and its parents, and the nearest Bot among them. */
  async function lineage(agentId: string) {
    const chain: string[] = [];
    let next: string | null = agentId;
    while (next && !chain.includes(next) && chain.length < LINEAGE_MAX) {
      chain.push(next);
      const agent: BotHandoffGateAgent | undefined = agents.get(next);
      if (!agent) break;
      const botIds = await ports.botIds(agent);
      if (botIds.length > 0) return { chain, botIds };
      next = getParentAgentIdFromLabels(agent.labels);
    }
    return { chain, botIds: [] as readonly string[] };
  }

  const caller = await lineage(callerAgentId);
  if (caller.botIds.length === 0) return null;
  const narrowing = caller.botIds.flatMap((botId) => {
    if (!rules) return [NO_ONE];
    return Object.hasOwn(rules, botId) ? [rules[botId]!] : [];
  });
  if (narrowing.length === 0) return null;

  const own = new Set(caller.botIds);
  return async (targetAgentId) => {
    // Its own parents stay reachable, so a helper can always report back.
    if (caller.chain.includes(targetAgentId)) return true;
    // An agent that is no Bot's (an ordinary chat) is not what this rule is about.
    return (await lineage(targetAgentId)).botIds.every(
      (botId) =>
        own.has(botId) ||
        narrowing.every((rule) => rule.mode === "only" && rule.botIds.includes(botId)),
    );
  };
}
