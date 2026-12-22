import type { Dot, DotChat } from "../model";
import type { BotRowFacts } from "./row-facts-model";

export interface LimitStop {
  dot: Dot;
  chat: DotChat;
}

/** Bots whose newest conversation the host stopped at its running-time limit. */
export function limitStops(
  bots: readonly Dot[],
  facts: ReadonlyMap<string, BotRowFacts>,
  chats: ReadonlyMap<string, DotChat>,
): LimitStop[] {
  return bots.flatMap((dot) => {
    const stop = facts.get(dot.id)?.budgetStop;
    const chat = chats.get(dot.id);
    // Only a confirmed stop is offered; a requested or refused one may still be running.
    return stop?.state === "stopped" && stop.reason === "running_time" && chat
      ? [{ dot, chat }]
      : [];
  });
}
