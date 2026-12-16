import type { BotHandoffRule } from "@getpaseo/protocol/bot-handoff-rules";
import type { BotsRequest, BotsResult } from "@getpaseo/protocol/bots";

export interface HandoffRuleClient {
  bots(request: BotsRequest): Promise<BotsResult>;
}

async function ask(client: HandoffRuleClient, request: BotsRequest): Promise<BotHandoffRule> {
  const result = await client.bots(request);
  if (result.type !== "handoff_rule") throw new Error("BOTS_UNAVAILABLE");
  return result.rule;
}

export function readHandoffRule(client: HandoffRuleClient, botId: string) {
  return ask(client, { action: "handoff_rule", botId });
}

/**
 * Saves on the Bot's computer, then on every other connected one, since each enforces its own copy.
 * Throws when the Bot's computer refuses; `complete` is false when another one did not save.
 */
export async function saveHandoffRule(input: {
  botId: string;
  rule: BotHandoffRule;
  home: HandoffRuleClient;
  others: readonly HandoffRuleClient[];
}): Promise<{ rule: BotHandoffRule; complete: boolean }> {
  const request: BotsRequest = { action: "set_handoff_rule", botId: input.botId, rule: input.rule };
  const rule = await ask(input.home, request);
  const rest = await Promise.allSettled(input.others.map((client) => ask(client, request)));
  return { rule, complete: rest.every((result) => result.status === "fulfilled") };
}
