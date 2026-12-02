import type { BotCallChannel } from "./channel.types";

/** Siri and system calls exist only in an iPhone build that includes them. */
export function createBotCallChannel(): BotCallChannel | null {
  return null;
}
