import type { ProviderFailureKind } from "./classification.js";
import type { PoolBench } from "../../../../features/providers/credential-pool/index.js";

/**
 * Time-based per-connection health. A connection that just failed for an account-scoped
 * reason is tried after healthy ones for a while, then re-enters on its own. Cooldowns only
 * reorder; a cooling connection that has not been tried this request is still a last resort,
 * so health can never remove the last available option.
 */
const COOLDOWN_MS: Partial<Record<ProviderFailureKind, number>> = {
  authentication: 10 * 60_000,
  billing: 5 * 60_000,
  usage: 5 * 60_000,
  rate: 60_000,
};
const MAX_COOLDOWN_MS = 6 * 60 * 60_000;
/** A model entitlement bench lasts until reset, so it is not capped like a quota window. */
const MAX_BENCH_MS = 366 * 24 * 60 * 60_000;

export class ProviderKeyHealth {
  private readonly until = new Map<string, number>();
  /** Per-model benches: a failure that blamed one model leaves the connection's other models. */
  private readonly modelUntil = new Map<string, number>();
  /** Terminal grants (revoked, suspended). Out of rotation until the person signs in again. */
  private readonly dead = new Set<string>();

  constructor(private readonly now: () => number = Date.now) {}

  recordFailure(id: string, kind: ProviderFailureKind, resetAt: number | null): void {
    const base = COOLDOWN_MS[kind];
    if (!base) return;
    const now = this.now();
    const hinted = resetAt && resetAt > now ? resetAt - now : 0;
    const duration = Math.min(Math.max(base, hinted), MAX_COOLDOWN_MS);
    this.until.set(id, now + duration);
  }

  /** Record a pool-sized bench from `planPoolRecovery`. */
  recordBench(id: string, bench: PoolBench, model?: string): void {
    if (bench.status === "dead") {
      this.dead.add(id);
      return;
    }
    const until = this.now() + Math.min(bench.ttlMs ?? 0, MAX_BENCH_MS);
    if (bench.scope === "model" && model)
      this.modelUntil.set(
        `${id}
${model}`,
        until,
      );
    else this.until.set(id, until);
  }

  isDead(id: string): boolean {
    return this.dead.has(id);
  }

  /** A new sign-in or an explicit reset returns a dead connection to rotation. */
  reset(id: string): void {
    this.dead.delete(id);
    this.until.delete(id);
    for (const key of this.modelUntil.keys())
      if (
        key.startsWith(`${id}
`)
      )
        this.modelUntil.delete(key);
  }

  recordSuccess(id: string, model?: string): void {
    this.until.delete(id);
    if (model)
      this.modelUntil.delete(`${id}
${model}`);
  }

  isCooling(id: string, model?: string): boolean {
    if (model) {
      const key = `${id}
${model}`;
      const modelUntil = this.modelUntil.get(key);
      if (modelUntil !== undefined) {
        if (modelUntil > this.now()) return true;
        this.modelUntil.delete(key);
      }
    }
    const until = this.until.get(id);
    if (until === undefined) return false;
    if (until > this.now()) return true;
    this.until.delete(id);
    return false;
  }
}
