import { formatResetTime } from "../../../routing/amble-routing/index.js";

/** Failure classes that stop further background wakes; authentication never does. */
type BotsUsageKind = "usage" | "rate";

const MINUTE = 60_000;
// Unknown reset: first wait, doubled by each consecutive failure up to the cap.
const BACKOFF = {
  usage: { base: 15 * MINUTE, cap: 120 * MINUTE },
  rate: { base: 2 * MINUTE, cap: 30 * MINUTE },
} as const;
// A provider-reported reset is honoured up to this ceiling, then re-tested.
const MAX_KNOWN_RESET = 7 * 24 * 60 * MINUTE;
const MAX_ENTRIES = 256;

interface Hold {
  kind: BotsUsageKind;
  provider: string;
  model: string | null;
  failures: number;
  resumesAt: number;
  resetKnown: boolean;
  /** Read back after a restart: kept while the Bot is not loaded yet. */
  restored?: true;
}

/** One saved hold. Provider ids, model names and times only. */
export interface PersistedBotsUsageHold extends Omit<Hold, "restored"> {
  agentId: string;
}

export interface BotsUsageHoldStore {
  load(): PersistedBotsUsageHold[];
  save(holds: readonly PersistedBotsUsageHold[]): void;
}

/** What the owner is shown while a hold lasts. */
export interface BotsUsageHoldView {
  kind: BotsUsageKind;
  resumesAt: number;
  resetKnown: boolean;
}

export interface BotsUsageHoldPorts {
  now(): number;
  /** The shared provider-failure classifier; raw provider text is never retained. */
  classify(message: string): BotsUsageKind | "authentication" | null;
  isSongAgent(agentId: string): Promise<boolean>;
  /** Current provider/model; a change means the specialist was reviewed onto new capacity. */
  target(agentId: string): { provider: string; model: string | null } | null;
  /**
   * Provider-reported reset (epoch ms) when the host has one; absent means bounded backoff. Told
   * which Bot failed and the failure texts, so the host can read the failure's own time and the
   * account's live usage window. The texts are never stored.
   */
  resetsAt?(
    provider: string,
    observedAt: number,
    context: { agentId: string; messages: string[] },
  ): number | null | Promise<number | null>;
  diagnostic?(code: "SONG_PROVIDER_USAGE_HELD" | "SONG_PROVIDER_USAGE_HOLD_SAVE_FAILED"): void;
  /** Keeps holds across restarts. */
  store?: BotsUsageHoldStore;
  /** Shows the hold to the owner while it lasts; null removes it. */
  publish?(agentId: string, hold: BotsUsageHoldView | null): void;
}

/**
 * Pause of background wakes for a Song specialist whose provider reported it is out of usage,
 * until the reset the host learned (the failure's own time or the account's live usage window),
 * else a bounded backoff. It only defers: the scheduler keeps the due cursor and run budget, and
 * the canonical conversation, drafts and history are untouched. It never changes provider or
 * model. With a store it survives a restart.
 */
export class BotsUsageHold {
  private readonly holds = new Map<string, Hold>();
  constructor(private readonly ports: BotsUsageHoldPorts) {
    let saved: PersistedBotsUsageHold[] = [];
    try {
      saved = ports.store?.load() ?? [];
    } catch {
      saved = [];
    }
    for (const { agentId, ...hold } of saved.slice(-MAX_ENTRIES))
      this.holds.set(agentId, { ...hold, restored: true });
    // Deleting the current entry while iterating a Map is safe.
    for (const agentId of this.holds.keys()) {
      const current = this.current(agentId);
      if (current) this.ports.publish?.(agentId, view(current));
    }
  }

  get size(): number {
    return this.holds.size;
  }

  /** Returns true when a background wake failure was a provider usage/rate limit. */
  async observeFailure(
    agentId: string,
    candidates: ReadonlyArray<string | null | undefined>,
  ): Promise<boolean> {
    const kinds = new Set(
      candidates.flatMap((message) => (message ? [this.ports.classify(message)] : [])),
    );
    let kind: "usage" | "rate" | null = null;
    if (kinds.has("usage")) kind = "usage";
    else if (kinds.has("rate")) kind = "rate";
    if (!kind || !(await this.ports.isSongAgent(agentId))) return false;
    const target = this.ports.target(agentId);
    if (!target) return false;
    const now = this.ports.now();
    const prior = this.holds.get(agentId);
    const failures =
      prior && prior.provider === target.provider && prior.model === target.model
        ? prior.failures + 1
        : 1;
    const reset = await this.learnedReset(agentId, target.provider, now, candidates);
    const resetKnown = reset !== null && reset > now;
    const wait = Math.min(BACKOFF[kind].base * 2 ** Math.min(failures - 1, 16), BACKOFF[kind].cap);
    this.holds.delete(agentId);
    this.holds.set(agentId, {
      kind,
      provider: target.provider,
      model: target.model,
      failures,
      resumesAt: resetKnown ? Math.min(reset, now + MAX_KNOWN_RESET) : now + wait,
      resetKnown,
    });
    while (this.holds.size > MAX_ENTRIES) this.holds.delete(this.holds.keys().next().value!);
    this.save();
    this.ports.publish?.(agentId, view(this.holds.get(agentId)!));
    this.ports.diagnostic?.("SONG_PROVIDER_USAGE_HELD");
    return true;
  }

  /** Sync so schedule admission and the claim loop never wait on this. */
  isHeld(agentId: string): boolean {
    return this.current(agentId) !== null;
  }

  /** A wake that ran proves the provider has capacity again. */
  succeeded(agentId: string): void {
    this.forget(agentId);
  }

  /** The owner explicitly retried; if the provider is still out of usage it re-holds. */
  release(agentId: string): void {
    this.forget(agentId);
  }

  /** Truthful owner-facing text, or null when nothing is held for the current provider/model. */
  notice(agentId: string): string | null {
    const hold = this.current(agentId);
    if (!hold) return null;
    const limit = hold.kind === "usage" ? "usage limit" : "rate limit";
    const when = hold.resetKnown
      ? `until the reset the provider reported (${new Date(hold.resumesAt).toISOString()})`
      : `until about ${new Date(hold.resumesAt).toISOString()}; the provider did not report a reset time, so this is a bounded wait`;
    return (
      `Provider ${hold.provider} reported that its ${limit} was reached. ` +
      `Background wakes for this specialist are paused ${when}. ` +
      `Your drafts and conversation are unchanged. To continue sooner, switch this specialist's provider or model through the reviewed flow; Bots never switch it automatically.`
    );
  }

  private current(agentId: string): Hold | null {
    const hold = this.holds.get(agentId);
    if (!hold) return null;
    const target = this.ports.target(agentId);
    // A saved hold waits for its Bot to load; a live one ends when its Bot is gone.
    if (!target && hold.restored) return hold.resumesAt > this.ports.now() ? hold : null;
    if (!target || target.provider !== hold.provider || target.model !== hold.model) {
      this.forget(agentId);
      return null;
    }
    // Expired holds stay only to keep the backoff ladder until a success or switch.
    return hold.resumesAt > this.ports.now() ? hold : null;
  }

  private async learnedReset(
    agentId: string,
    provider: string,
    now: number,
    candidates: ReadonlyArray<string | null | undefined>,
  ): Promise<number | null> {
    if (!this.ports.resetsAt) return null;
    const messages = candidates.flatMap((message) => (message ? [message] : []));
    try {
      return (await this.ports.resetsAt(provider, now, { agentId, messages })) ?? null;
    } catch {
      return null;
    }
  }

  private forget(agentId: string): void {
    if (!this.holds.delete(agentId)) return;
    this.save();
    this.ports.publish?.(agentId, null);
  }

  /** Never throws: a hold that could not be saved still holds until the host stops. */
  private save(): void {
    if (!this.ports.store) return;
    try {
      const holds: PersistedBotsUsageHold[] = [];
      for (const [agentId, hold] of this.holds)
        holds.push({
          agentId,
          kind: hold.kind,
          provider: hold.provider,
          model: hold.model,
          failures: hold.failures,
          resumesAt: hold.resumesAt,
          resetKnown: hold.resetKnown,
        });
      this.ports.store.save(holds);
    } catch {
      this.ports.diagnostic?.("SONG_PROVIDER_USAGE_HOLD_SAVE_FAILED");
    }
  }
}

function view(hold: Hold): BotsUsageHoldView {
  return { kind: hold.kind, resumesAt: hold.resumesAt, resetKnown: hold.resetKnown };
}

/** The background-work kind a held Bot shows; older apps list it as other work with Stop. */
export const BOTS_USAGE_HOLD_KIND = "usage-hold";

/** "Paused until 9:40 PM (usage limit)", in the host's zone like other reset times. */
export function usageHoldDescription(
  hold: BotsUsageHoldView,
  now: number,
  timeZone?: string,
): string {
  const when = formatResetTime(hold.resumesAt, { now, ...(timeZone ? { timeZone } : {}) });
  const limit = hold.kind === "usage" ? "usage limit" : "rate limit";
  return `Paused until ${hold.resetKnown ? "" : "about "}${when} (${limit})`;
}
