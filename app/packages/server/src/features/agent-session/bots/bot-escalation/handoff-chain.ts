import { createHash } from "node:crypto";

/**
 * Host-side memory of one bot-to-bot exchange, kept across runs.
 *
 * `maxDepth` and the per-run cap bound a single run. A completion notice starts a new run for the
 * asker with depth 0 and no hops, so a bot can hand the same work back and forth without either
 * cap ever tripping. The chain remembers the exchange by its root asker instead, so a new run of
 * the same bot continues the count. Nothing here comes from tool arguments except the task text,
 * which is only hashed.
 *
 * The chain rules: a runtime-owned hop count, refusing an identical ask twice, and giving a
 * reservation back when a send definitely did not leave. See
 * docs/analysis/hermes-bot-mode-20261121/proposal.md.
 */

export type BotHandoffChainRefusalCode = "BOT_HANDOFF_CHAIN_EXCEEDED" | "BOT_HANDOFF_DUPLICATE";

export const DEFAULT_BOT_HANDOFF_MAX_CHAIN = 6;
/** A chain nobody has extended for this long is over; the next handoff starts a new one. */
export const BOT_HANDOFF_CHAIN_TTL_MS = 10 * 60_000;
/** Bound on remembered chains, so a long-running host does not grow without limit. */
const MAX_TRACKED_CHAINS = 500;

export interface BotHandoffChainOptions {
  /** Handoffs allowed in one chain, across runs. */
  maxHops: number;
  ttlMs?: number;
  now?: () => number;
}

export type BotHandoffChainAdmission =
  | {
      type: "allow";
      /** Gives the reservation back when the handoff definitely did not leave. Idempotent. */
      release(): void;
    }
  | { type: "refuse"; code: BotHandoffChainRefusalCode };

interface Chain {
  hops: number;
  asks: Set<string>;
  updatedAt: number;
}

/** Parses BOT_HANDOFF_MAX_CHAIN. Anything but a positive integer uses the fallback. */
export function parseBotHandoffMaxChain(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 ? value : fallback;
}

function askKey(targetAgentId: string, task: string): string {
  const normalized = task.split(/\s+/).filter(Boolean).join(" ");
  return `${targetAgentId}:${createHash("sha256").update(normalized).digest("hex")}`;
}

export class BotHandoffChain {
  private readonly chains = new Map<string, Chain>();
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(private readonly options: BotHandoffChainOptions) {
    this.ttlMs = options.ttlMs ?? BOT_HANDOFF_CHAIN_TTL_MS;
    this.now = options.now ?? Date.now;
  }

  /**
   * Checks one handoff from the chain rooted at `rootAgentId` and, when it is allowed, reserves
   * its hop and its ask. The reservation stands unless `release()` is called.
   */
  admit(
    rootAgentId: string,
    targetAgentId: string,
    task: string,
    options?: { allowDuplicate?: boolean },
  ): BotHandoffChainAdmission {
    const at = this.now();
    this.sweep(at);
    let chain = this.chains.get(rootAgentId);
    if (!chain) {
      chain = { hops: 0, asks: new Set(), updatedAt: at };
      this.chains.set(rootAgentId, chain);
    }
    if (chain.hops >= this.options.maxHops)
      return { type: "refuse", code: "BOT_HANDOFF_CHAIN_EXCEEDED" };
    const ask = askKey(targetAgentId, task);
    if (chain.asks.has(ask) && options?.allowDuplicate !== true)
      return { type: "refuse", code: "BOT_HANDOFF_DUPLICATE" };
    chain.hops += 1;
    chain.asks.add(ask);
    chain.updatedAt = at;
    const reserved = chain;
    let released = false;
    return {
      type: "allow",
      release: () => {
        if (released) return;
        released = true;
        // The chain may have expired and been replaced; only undo a reservation still standing.
        if (this.chains.get(rootAgentId) !== reserved) return;
        reserved.hops = Math.max(0, reserved.hops - 1);
        reserved.asks.delete(ask);
      },
    };
  }

  /** Ends a chain at once, for example when a person speaks to the root bot. */
  reset(rootAgentId: string): void {
    this.chains.delete(rootAgentId);
  }

  private sweep(at: number): void {
    for (const [key, chain] of this.chains)
      if (at - chain.updatedAt > this.ttlMs) this.chains.delete(key);
    while (this.chains.size > MAX_TRACKED_CHAINS) {
      const oldest = this.chains.keys().next().value;
      if (oldest === undefined) break;
      this.chains.delete(oldest);
    }
  }
}
