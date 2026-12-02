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
}

export interface BotsUsageHoldPorts {
  now(): number;
  /** The shared provider-failure classifier; raw provider text is never retained. */
  classify(message: string): BotsUsageKind | "authentication" | null;
  isSongAgent(agentId: string): Promise<boolean>;
  /** Current provider/model; a change means the specialist was reviewed onto new capacity. */
  target(agentId: string): { provider: string; model: string | null } | null;
  /** Provider-reported reset (epoch ms) when the host has one; absent means bounded backoff. */
  resetsAt?(provider: string, observedAt: number): number | null;
  diagnostic?(code: "SONG_PROVIDER_USAGE_HELD"): void;
}

/**
 * In-memory pause of background wakes for a Song specialist whose provider reported it is
 * out of usage. It only defers: the scheduler keeps the due cursor and run budget, and the
 * canonical conversation, drafts and history are untouched. It never changes provider or
 * model. A restart forgets it; the next failed wake re-establishes it.
 */
export class BotsUsageHold {
  private readonly holds = new Map<string, Hold>();
  constructor(private readonly ports: BotsUsageHoldPorts) {}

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
    const reset = this.ports.resetsAt?.(target.provider, now) ?? null;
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
    this.ports.diagnostic?.("SONG_PROVIDER_USAGE_HELD");
    return true;
  }

  /** Sync so schedule admission and the claim loop never wait on this. */
  isHeld(agentId: string): boolean {
    return this.current(agentId) !== null;
  }

  /** A wake that ran proves the provider has capacity again. */
  succeeded(agentId: string): void {
    this.holds.delete(agentId);
  }

  /** The owner explicitly retried; if the provider is still out of usage it re-holds. */
  release(agentId: string): void {
    this.holds.delete(agentId);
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
    if (!target || target.provider !== hold.provider || target.model !== hold.model) {
      this.holds.delete(agentId);
      return null;
    }
    // Expired holds stay only to keep the backoff ladder until a success or switch.
    return hold.resumesAt > this.ports.now() ? hold : null;
  }
}
