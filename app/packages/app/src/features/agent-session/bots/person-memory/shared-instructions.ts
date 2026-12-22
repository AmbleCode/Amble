import {
  EVERY_BOT_INSTRUCTIONS_ID,
  renderEveryBotInstructions,
} from "@getpaseo/protocol/bot-knowledge";
import { requestBotsKnowledge } from "../host-capabilities";

/**
 * Adds the owner's "Instructions for every Bot" to a Bot chat's first-message context. They are
 * read as the message is sent and not saved with the draft, so a retry cannot conflict. A computer
 * that cannot answer, or a person who is not its owner, leaves the context as it was.
 */
export async function withEveryBotInstructions(
  serverId: string,
  context: string,
  request = requestBotsKnowledge,
): Promise<string> {
  try {
    const result = await request(serverId, { action: "person_list" });
    if (result.type !== "person-facts") return context;
    const fact = result.facts.find((row) => row.id === EVERY_BOT_INSTRUCTIONS_ID && row.enabled);
    return fact ? `${context}\n\n${renderEveryBotInstructions(fact.text)}` : context;
  } catch {
    return context;
  }
}
