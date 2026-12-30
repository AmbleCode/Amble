// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit-notifier),
// dashboard/api/watch_memory.py at 44945323934240750135a972182239446e792842.
// Modified by Amble: the levels are kept in one small JSON file under the computer's Amble home, not
// SQLite, and the memory that is read is the chat's own host memory (`memoryForAgent`), not a Hermes profile.
//
// Call-scoped Watch memory. A grant may lose access, never gain it back.
//
// The person (or the Watch, over its sealed grant) switches a call's memory scope off. That is saved
// as a tombstone keyed by a digest of the scope, so a later grant, renewal or restart cannot turn it
// back on: levels only ever go down.
import { createHash } from "node:crypto";

/** 0 off, 1 context, 2 recall. A scope the computer has never admitted is off. */
export type WatchMemoryLevel = 0 | 1 | 2;
const OFF = 0;
const CONTEXT = 1;
const RECALL = 2;

const SCOPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Bounded so a Watch that makes a scope per call cannot grow the file for ever; oldest go first. */
const MAX_SCOPES = 4096;

export const isWatchMemoryScope = (scope: unknown): scope is string =>
  typeof scope === "string" && SCOPE.test(scope);

export interface WatchMemoryPersistence {
  read(): Promise<Record<string, number>>;
  write(levels: Record<string, number>): Promise<void>;
}

const digest = (scope: string) => createHash("sha256").update(scope, "ascii").digest("hex");

function level(value: unknown): WatchMemoryLevel {
  return value === CONTEXT || value === RECALL ? value : OFF;
}

export class WatchMemoryScopes {
  private levels: Map<string, WatchMemoryLevel> | null = null;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly persistence?: WatchMemoryPersistence,
    private readonly maxScopes = MAX_SCOPES,
  ) {}

  private async load(): Promise<Map<string, WatchMemoryLevel>> {
    if (this.levels) return this.levels;
    const stored = await this.persistence?.read().catch(() => ({}));
    this.levels = new Map(
      Object.entries(stored ?? {})
        .filter(([key]) => /^[0-9a-f]{64}$/.test(key))
        .map(([key, value]) => [key, level(value)]),
    );
    return this.levels;
  }

  /** Calls are serialized so two near-simultaneous writes merge as the lower level. */
  private exclusive<T>(work: () => Promise<T>): Promise<T> {
    const next = this.chain.then(work, work);
    this.chain = next.catch(() => undefined);
    return next;
  }

  /**
   * Admits a scope at a ceiling, or lowers it. The result is the level now in force: an existing
   * lower level wins, so a scope that was switched off stays off.
   */
  private lower(scope: string, ceiling: WatchMemoryLevel): Promise<WatchMemoryLevel> {
    return this.exclusive(async () => {
      const levels = await this.load();
      const key = digest(scope);
      const known = levels.get(key);
      const next = known === undefined ? ceiling : (Math.min(known, ceiling) as WatchMemoryLevel);
      levels.delete(key);
      levels.set(key, next);
      while (levels.size > this.maxScopes) {
        const oldest = levels.keys().next();
        if (oldest.done) break;
        levels.delete(oldest.value);
      }
      // A level that cannot be saved is not a level: memory is refused rather than risk a regain.
      await this.persistence?.write(Object.fromEntries(levels));
      return next;
    });
  }

  /** A call's scope at its first grant. Returns the level now in force, 0 when it is off. */
  admit(scope: string, recall: boolean): Promise<WatchMemoryLevel> {
    return this.lower(scope, recall ? RECALL : CONTEXT).catch(() => OFF);
  }

  /** The level in force for a scope; 0 for off, unknown or unreadable. */
  current(scope: string): Promise<WatchMemoryLevel> {
    return this.exclusive(async () => (await this.load()).get(digest(scope)) ?? OFF).catch(
      () => OFF,
    );
  }

  /** Switch a scope off for good. Resolves true once the tombstone is saved. */
  revoke(scope: string): Promise<boolean> {
    return this.lower(scope, OFF).then(
      () => true,
      () => false,
    );
  }
}
