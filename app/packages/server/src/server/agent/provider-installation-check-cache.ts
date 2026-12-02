import pLimit, { type LimitFunction } from "p-limit";

/**
 * Installation checks are filesystem-only, but on a busy host
 * each one can take longer than its deadline. Without a memory of the answer every snapshot read
 * started a fresh check per provider, forever. This cache gives the checks one shared answer per
 * (base provider, launch command, PATH), one in-flight check per key, a small global concurrency
 * limit, and exponential backoff after a failure or timeout. A forced refresh always runs a real
 * check.
 */

export const INSTALLATION_POSITIVE_TTL_MS = 60_000;
export const INSTALLATION_MISSING_TTL_MS = 5 * 60_000;
export const INSTALLATION_FAILURE_BASE_TTL_MS = 150_000;
export const INSTALLATION_FAILURE_MAX_TTL_MS = 30 * 60_000;
export const INSTALLATION_MISSING_MAX_TTL_MS = 30 * 60_000;
export const INSTALLATION_CONCURRENCY = 3;
/** Upper bound for one background check; a hung check must not hold a slot for the refresh deadline. */
export const INSTALLATION_CHECK_TIMEOUT_CAP_MS = 15_000;

export type InstallationOutcome =
  | { readonly state: "installed" }
  | { readonly state: "missing" }
  | { readonly state: "failed"; readonly error: unknown };

export interface InstallationCheckCacheOptions {
  now?: () => number;
  concurrency?: number;
  positiveTtlMs?: number;
  missingTtlMs?: number;
  failureBaseTtlMs?: number;
  failureMaxTtlMs?: number;
}

interface Entry {
  readonly baseId: string;
  readonly outcome: InstallationOutcome;
  readonly expiresAt: number;
}

interface Inflight {
  readonly baseId: string;
  readonly forced: boolean;
  promise: Promise<InstallationOutcome>;
}

export interface InstallationCheckRequest {
  /** Bypass a remembered answer and run a real check. */
  force?: boolean;
  /** Setup-initiated checks are user actions and are not queued behind background checks. */
  limited?: boolean;
}

export class InstallationCheckCache {
  private readonly entries = new Map<string, Entry>();
  private readonly inflight = new Map<string, Inflight>();
  private readonly failures = new Map<string, number>();
  /** Consecutive "missing" answers per key, with their base provider. */
  private readonly misses = new Map<string, { baseId: string; count: number }>();
  /** Keys whose last definitive answer was "installed", with their base provider. */
  private readonly found = new Map<string, string>();
  private readonly limit: LimitFunction;
  private readonly now: () => number;
  private readonly positiveTtlMs: number;
  private readonly missingTtlMs: number;
  private readonly failureBaseTtlMs: number;
  private readonly failureMaxTtlMs: number;
  /** Bumped by invalidation so a check that started earlier cannot store its answer. */
  private epoch = 0;

  constructor(options: InstallationCheckCacheOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.limit = pLimit(options.concurrency ?? INSTALLATION_CONCURRENCY);
    this.positiveTtlMs = options.positiveTtlMs ?? INSTALLATION_POSITIVE_TTL_MS;
    this.missingTtlMs = options.missingTtlMs ?? INSTALLATION_MISSING_TTL_MS;
    this.failureBaseTtlMs = options.failureBaseTtlMs ?? INSTALLATION_FAILURE_BASE_TTL_MS;
    this.failureMaxTtlMs = options.failureMaxTtlMs ?? INSTALLATION_FAILURE_MAX_TTL_MS;
  }

  /** The remembered answer, only while it is still fresh. Never starts a check. */
  peek(key: string): InstallationOutcome | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.outcome;
  }

  /**
   * The last check that got an answer found the CLI, however long ago. A failed or timed-out
   * check does not change it.
   */
  lastInstalled(key: string): boolean {
    return this.found.has(key);
  }

  /** A fresh answer or the check already running for this key. Never starts a check. */
  observe(key: string): InstallationOutcome | Promise<InstallationOutcome> | undefined {
    return this.peek(key) ?? this.inflight.get(key)?.promise;
  }

  /**
   * Resolves installed/missing; rejects with the original error when the check failed or timed
   * out (the same error is replayed while the failure backoff lasts).
   */
  async check(
    key: string,
    baseId: string,
    check: () => Promise<boolean>,
    request: InstallationCheckRequest = {},
  ): Promise<boolean> {
    const force = request.force === true;
    let outcome: InstallationOutcome | undefined = force ? undefined : this.peek(key);
    if (!outcome) {
      const running = this.inflight.get(key);
      // A forced request must reflect the machine now, so it only joins another forced check.
      const joinable = running && (!force || running.forced);
      outcome = await (joinable
        ? running.promise
        : this.start(key, baseId, check, force, request.limited !== false));
    }
    if (outcome.state === "failed") throw outcome.error;
    return outcome.state === "installed";
  }

  /** Forget answers (and failure backoff) for these base providers, e.g. after an install. */
  invalidate(baseIds: Iterable<string>): void {
    const ids = new Set(baseIds);
    if (ids.size === 0) return;
    this.epoch += 1;
    for (const [key, baseId] of this.found) if (ids.has(baseId)) this.found.delete(key);
    for (const [key, miss] of this.misses) if (ids.has(miss.baseId)) this.misses.delete(key);
    for (const [key, entry] of this.entries) {
      if (ids.has(entry.baseId)) {
        this.entries.delete(key);
        this.failures.delete(key);
      }
    }
    // A check that began before the change describes the old configuration.
    for (const [key, running] of this.inflight) {
      if (ids.has(running.baseId)) this.inflight.delete(key);
    }
  }

  clear(): void {
    this.epoch += 1;
    this.entries.clear();
    this.failures.clear();
    this.found.clear();
    this.misses.clear();
    this.inflight.clear();
    this.limit.clearQueue();
  }

  private start(
    key: string,
    baseId: string,
    check: () => Promise<boolean>,
    forced: boolean,
    limited: boolean,
  ): Promise<InstallationOutcome> {
    const epoch = this.epoch;
    const execute = limited ? () => this.limit(check) : check;
    const record: Inflight = { baseId, forced, promise: Promise.resolve({ state: "missing" }) };
    record.promise = (async (): Promise<InstallationOutcome> => {
      try {
        return (await execute()) ? { state: "installed" } : { state: "missing" };
      } catch (error) {
        return { state: "failed", error };
      }
    })().then((outcome) => {
      if (this.inflight.get(key) === record) this.inflight.delete(key);
      if (epoch === this.epoch) this.remember(key, baseId, outcome);
      return outcome;
    });
    this.inflight.set(key, record);
    return record.promise;
  }

  private remember(key: string, baseId: string, outcome: InstallationOutcome): void {
    let ttl: number;
    if (outcome.state === "failed") {
      const failures = (this.failures.get(key) ?? 0) + 1;
      this.failures.set(key, failures);
      ttl = Math.min(this.failureMaxTtlMs, this.failureBaseTtlMs * 2 ** (failures - 1));
    } else {
      this.failures.delete(key);
      if (outcome.state === "installed") {
        this.misses.delete(key);
        this.found.set(key, baseId);
        ttl = this.positiveTtlMs;
      } else {
        // A CLI that stays missing is looked for less and less often.
        const count = (this.misses.get(key)?.count ?? 0) + 1;
        this.misses.set(key, { baseId, count });
        this.found.delete(key);
        ttl = Math.min(INSTALLATION_MISSING_MAX_TTL_MS, this.missingTtlMs * 2 ** (count - 1));
      }
    }
    this.entries.set(key, { baseId, outcome, expiresAt: this.now() + ttl });
  }
}
