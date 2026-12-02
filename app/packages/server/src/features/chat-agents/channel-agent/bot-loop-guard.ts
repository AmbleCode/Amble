import { createHash } from "node:crypto";

/**
 * Host-side bot-to-bot loop guard (ADR-0202). Portions Copyright (c) 2025 Nous Research
 * (MIT): a sliding budget per conversation with a
 * cooldown once it trips, plus chain rules (a human message starts a new chain, each bot message is a
 * hop, a repeated ask is one hop, and a bot answering the reply this bot just sent is not answered
 * again). The TypeScript is original. It covers platforms whose events carry no bot flag (Matrix) for
 * senders the owner marked in `botUserIds`.
 */
export interface BotLoopGuardSettings {
  enabled: boolean;
  maxEvents: number;
  windowMs: number;
  cooldownMs: number;
  maxHops: number;
  /** When false (default) a bot answering our reply is not answered again. */
  botRepliesExpectReply: boolean;
}
export const DEFAULT_BOT_LOOP_GUARD: BotLoopGuardSettings = {
  enabled: true,
  maxEvents: 20,
  windowMs: 300_000,
  cooldownMs: 600_000,
  maxHops: 4,
  botRepliesExpectReply: false,
};
export type BotGuardState =
  | "disabled"
  | "ok"
  | "human"
  | "tripped"
  | "cooldown"
  | "max_hops"
  | "duplicate"
  | "reply_to_reply";

interface Chain {
  hops: number;
  asks: Set<string>;
  repliedTo: string;
  updated: number;
}

export function createBotLoopGuard(options?: {
  settings?: Partial<BotLoopGuardSettings>;
  now?: () => number;
}) {
  const settings = { ...DEFAULT_BOT_LOOP_GUARD, ...options?.settings };
  const now = options?.now ?? Date.now;
  const events = new Map<string, number[]>();
  const cooldownUntil = new Map<string, number>();
  const chains = new Map<string, Chain>();
  let lastSweep = 0;
  function sweep(t: number) {
    if (t - lastSweep < settings.windowMs) return;
    lastSweep = t;
    for (const [key, list] of events)
      if (list.length === 0 || list[list.length - 1]! <= t - settings.windowMs) events.delete(key);
    for (const [key, until] of cooldownUntil) if (until <= t) cooldownUntil.delete(key);
    for (const [key, chain] of chains)
      if (t - chain.updated > settings.cooldownMs) chains.delete(key);
  }
  return {
    /**
     * Judge one admitted inbound message. `isBot` is true for a sender the owner marked as a bot.
     * A human message resets the conversation's chain and is always allowed.
     */
    admit(input: {
      conversation: string;
      sender: string;
      text: string;
      isBot: boolean;
    }): { allowed: boolean; state: BotGuardState } {
      if (!settings.enabled) return { allowed: true, state: "disabled" };
      const t = now();
      sweep(t);
      if (!input.isBot) {
        chains.delete(input.conversation);
        return { allowed: true, state: "human" };
      }
      if ((cooldownUntil.get(input.conversation) ?? 0) > t)
        return { allowed: false, state: "cooldown" };
      const list = events.get(input.conversation) ?? [];
      const recent = list.filter((at) => at > t - settings.windowMs);
      if (recent.length >= settings.maxEvents) {
        cooldownUntil.set(input.conversation, t + settings.cooldownMs);
        events.delete(input.conversation);
        return { allowed: false, state: "tripped" };
      }
      let chain = chains.get(input.conversation);
      if (!chain || t - chain.updated > settings.cooldownMs) {
        chain = { hops: 0, asks: new Set(), repliedTo: "", updated: t };
        chains.set(input.conversation, chain);
      }
      chain.updated = t;
      const ask = `${input.sender}\u0000${createHash("sha256")
        .update(input.text.split(/\s+/u).filter(Boolean).join(" "))
        .digest("hex")}`;
      if (chain.asks.has(ask)) return { allowed: false, state: "duplicate" };
      if (!settings.botRepliesExpectReply && chain.repliedTo === input.sender)
        return { allowed: false, state: "reply_to_reply" };
      if (chain.hops >= settings.maxHops) return { allowed: false, state: "max_hops" };
      chain.hops += 1;
      chain.asks.add(ask);
      recent.push(t);
      events.set(input.conversation, recent);
      return { allowed: true, state: "ok" };
    },
    /** Our reply to bot `recipient` was delivered: its next message is an answer to an answer. */
    noteReply(conversation: string, recipient: string) {
      if (!settings.enabled) return;
      const chain = chains.get(conversation);
      if (chain) chain.repliedTo = recipient;
    },
  };
}
export type BotLoopGuard = ReturnType<typeof createBotLoopGuard>;
