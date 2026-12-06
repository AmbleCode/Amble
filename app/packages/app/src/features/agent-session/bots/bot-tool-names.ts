import { formerBotToolName } from "@getpaseo/protocol/bots-compat-aliases";

/**
 * COMPAT(botToolNames): added in v0.1.11, remove after 2027-05-07. The former agent tools became
 * Bots tools. A prompt written here can reach a bot on a computer that has not updated, where the
 * tool still has its former name, so the prompt names both. The former names live in the protocol
 * compat alias module.
 */
export function botToolRef(current: string): string {
  const former = formerBotToolName(current);
  return former === undefined
    ? current
    : `${current} (${former} on a computer that has not updated)`;
}
