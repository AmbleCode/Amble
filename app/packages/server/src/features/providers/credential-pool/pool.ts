import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PoolBench } from "./failure-policy.js";
import {
  keepExistingFilePrivate,
  writePrivateFileAtomicSync,
} from "../../../server/private-files.js";
import {
  EMPTY_POOL_FILE,
  PoolFileSchema,
  type PoolAuthType,
  type PoolFile,
  type PoolStrategy,
  type PooledCredential,
} from "./types.js";

export const POOL_FILE_NAME = "credential-pool.json";
export const MAX_CONCURRENT_PER_CREDENTIAL = 1;

/** Env keys and the shared Claude Code login are borrowed: their owner holds the secret. */
export function isBorrowedSource(source: string): boolean {
  return source.startsWith("env:") || source === "claude_code";
}

export class CredentialNotSavedError extends Error {
  constructor() {
    super("The credential could not be saved; nothing was added.");
    this.name = "CredentialNotSavedError";
  }
}

export interface AddEntryInput {
  provider: string;
  connectionId?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAtMs?: number;
  baseUrl?: string;
  idToken?: string;
  accountId?: string;
  label: string;
  email?: string;
  authType: PoolAuthType;
  source: string;
  /** Position in fill-first order. Absent appends. */
  priority?: number;
  accountFingerprint?: string;
}

export interface AddEntryResult {
  entry: PooledCredential;
  /** Another entry in this pool already points at the same underlying account. */
  sameAccountAs?: string;
}

export interface SelectOptions {
  model?: string;
  /** Entry ids to skip, such as ones already tried this request. */
  exclude?: ReadonlySet<string>;
}

export interface PoolOptions {
  home: string;
  now?: () => number;
  random?: () => number;
}

/**
 * The pool's entry state for every provider. Portions Copyright (c) 2025 Nous Research (MIT).
 * Reads and writes one owner-only file. A file written by a newer Amble is used in memory and
 * never written over; an unreadable file is kept aside and replaced by an empty pool.
 */
export class CredentialPool {
  private readonly file: string;
  private readonly now: () => number;
  private readonly random: () => number;
  private state: PoolFile = structuredClone(EMPTY_POOL_FILE);
  private persistDisabled = false;
  /** In-memory leases for delegated work: entry id to holders. */
  private readonly leases = new Map<string, number>();

  constructor(options: PoolOptions) {
    this.file = path.join(options.home, POOL_FILE_NAME);
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
    this.load();
  }

  /** Re-read the file, picking up a peer process's writes (merged on read). */
  reload(): this {
    this.load();
    return this;
  }

  // ---- reading ---------------------------------------------------------------------------

  providers(): string[] {
    return Object.keys(this.state.credentialPool).filter(
      (provider) => this.state.credentialPool[provider].length > 0,
    );
  }

  list(provider: string): PooledCredential[] {
    return [...(this.state.credentialPool[provider] ?? [])].sort((a, b) => a.priority - b.priority);
  }

  get(provider: string, id: string): PooledCredential | undefined {
    return this.state.credentialPool[provider]?.find((entry) => entry.id === id);
  }

  strategyMap(): Record<string, PoolStrategy> {
    return { ...this.state.strategies };
  }

  strategyOf(provider: string): PoolStrategy {
    return this.state.strategies[provider] ?? "fill_first";
  }

  adoptsExternalLogins(): boolean {
    return this.state.adoptExternalLogins;
  }

  isSourceSuppressed(provider: string, source: string): boolean {
    return (this.state.suppressedSources[provider] ?? []).includes(source);
  }

  /** Whether an entry can serve a request now, for the given model. */
  isAvailable(entry: PooledCredential, model?: string): boolean {
    const now = this.now();
    if (entry.lastStatus === "dead") return false;
    if (
      entry.lastStatus === "exhausted" &&
      entry.exhaustedUntil !== undefined &&
      entry.exhaustedUntil > now
    )
      return false;
    if (model) {
      const cooldown = entry.modelCooldowns[model];
      if (cooldown && cooldown.until > now) return false;
    }
    return true;
  }

  available(provider: string, options: SelectOptions = {}): PooledCredential[] {
    return this.list(provider).filter(
      (entry) => !options.exclude?.has(entry.id) && this.isAvailable(entry, options.model),
    );
  }

  /** Earliest time any benched, non-dead entry becomes usable again, or null. */
  nextAvailableAt(provider: string, model?: string): number | null {
    const now = this.now();
    let earliest: number | null = null;
    for (const entry of this.list(provider)) {
      if (entry.lastStatus === "dead") continue;
      const times = [
        entry.exhaustedUntil,
        model ? entry.modelCooldowns[model]?.until : undefined,
      ].filter((value): value is number => value !== undefined && value > now);
      if (times.length === 0) continue;
      const until = Math.max(...times);
      if (earliest === null || until < earliest) earliest = until;
    }
    return earliest;
  }

  // ---- selection -------------------------------------------------------------------------

  /** The entry the next request would use. Counts nothing and moves nothing. */
  peek(provider: string, options: SelectOptions = {}): PooledCredential | undefined {
    return this.pick(provider, options);
  }

  /** Pick and count a use. Round-robin advances its cursor. */
  select(provider: string, options: SelectOptions = {}): PooledCredential | undefined {
    const entry = this.pick(provider, options);
    if (entry) this.commit(provider, entry.id);
    return entry;
  }

  /** Record that an entry was used for a request. */
  commit(provider: string, id: string): void {
    const entry = this.get(provider, id);
    if (!entry) return;
    entry.requestCount += 1;
    this.state.cursors[provider] = id;
    this.persist();
  }

  private pick(provider: string, options: SelectOptions): PooledCredential | undefined {
    const candidates = this.available(provider, options);
    if (candidates.length === 0) return undefined;
    const strategy = this.strategyOf(provider);
    if (strategy === "fill_first") return candidates[0];
    if (strategy === "least_used")
      return candidates.reduce((best, entry) =>
        entry.requestCount < best.requestCount ? entry : best,
      );
    if (strategy === "random")
      return candidates[
        Math.min(Math.floor(this.random() * candidates.length), candidates.length - 1)
      ];
    // round_robin: the entry after the one served last, wrapping.
    const cursor = this.state.cursors[provider];
    const ordered = this.list(provider);
    const lastIndex = ordered.findIndex((entry) => entry.id === cursor);
    for (let step = 1; step <= ordered.length; step += 1) {
      const next = ordered[(lastIndex + step + ordered.length) % ordered.length];
      if (candidates.some((entry) => entry.id === next.id)) return next;
    }
    return candidates[0];
  }

  // ---- leases (delegated work) -----------------------------------------------------------

  /**
   * Lease the least-leased available entry so concurrent children do not share one rotating key
   * Returns undefined when every entry is at its cap.
   */
  acquireLease(provider: string, options: SelectOptions = {}): PooledCredential | undefined {
    const candidates = this.available(provider, options).filter(
      (entry) => (this.leases.get(entry.id) ?? 0) < MAX_CONCURRENT_PER_CREDENTIAL,
    );
    if (candidates.length === 0) return undefined;
    const chosen = candidates.reduce((best, entry) =>
      (this.leases.get(entry.id) ?? 0) < (this.leases.get(best.id) ?? 0) ? entry : best,
    );
    this.leases.set(chosen.id, (this.leases.get(chosen.id) ?? 0) + 1);
    this.commit(provider, chosen.id);
    return chosen;
  }

  releaseLease(id: string): void {
    const held = this.leases.get(id) ?? 0;
    if (held <= 1) this.leases.delete(id);
    else this.leases.set(id, held - 1);
  }

  // ---- changing --------------------------------------------------------------------------

  /** Append, persist, then verify the store holds the row. */
  addEntry(input: AddEntryInput): AddEntryResult {
    const entries = (this.state.credentialPool[input.provider] ??= []);
    if (entries.length >= 100) throw new Error("Remove a saved account before adding another.");
    const sameAccount = input.accountFingerprint
      ? entries.find((entry) => entry.accountFingerprint === input.accountFingerprint)
      : undefined;
    const entry: PooledCredential = {
      id: this.newId(),
      provider: input.provider,
      ...(input.connectionId ? { connectionId: input.connectionId } : {}),
      ...(input.accessToken ? { accessToken: input.accessToken } : {}),
      ...(input.refreshToken ? { refreshToken: input.refreshToken } : {}),
      ...(input.expiresAtMs !== undefined ? { expiresAtMs: input.expiresAtMs } : {}),
      ...(input.baseUrl ? { baseUrl: input.baseUrl } : {}),
      ...(input.idToken ? { idToken: input.idToken } : {}),
      ...(input.accountId ? { accountId: input.accountId } : {}),
      label: input.label,
      ...(input.email ? { email: input.email } : {}),
      authType: input.authType,
      source: input.source,
      priority: entries.length === 0 ? 0 : Math.max(...entries.map((e) => e.priority)) + 1,
      lastStatus: "ok",
      requestCount: 0,
      modelCooldowns: {},
      createdAt: this.now(),
      ...(input.accountFingerprint ? { accountFingerprint: input.accountFingerprint } : {}),
    };
    entries.push(entry);
    // Re-adding a source clears its suppression so it can seed again.
    const suppressed = this.state.suppressedSources[input.provider];
    if (suppressed)
      this.state.suppressedSources[input.provider] = suppressed.filter((s) => s !== input.source);
    if (input.priority !== undefined) this.moveInMemory(input.provider, entry.id, input.priority);
    this.persist();
    if (!this.persistedHas(input.provider, entry.id)) throw new CredentialNotSavedError();
    return { entry, ...(sameAccount ? { sameAccountAs: sameAccount.id } : {}) };
  }

  /**
   * Remove an entry by id. A seeded source is also suppressed so the next load does not bring it
   * back; a manual entry is just deleted.
   */
  removeEntry(provider: string, id: string): PooledCredential | undefined {
    const entries = this.state.credentialPool[provider];
    const index = entries?.findIndex((entry) => entry.id === id) ?? -1;
    if (!entries || index < 0) return undefined;
    const [removed] = entries.splice(index, 1);
    if (!removed.source.startsWith("manual")) {
      const list = (this.state.suppressedSources[provider] ??= []);
      if (!list.includes(removed.source)) list.push(removed.source);
    }
    this.renumber(provider);
    this.leases.delete(id);
    this.persist();
    return removed;
  }

  /** Clamp and renumber, returning the effective position. */
  moveEntry(provider: string, id: string, position: number): number | undefined {
    if (!this.get(provider, id)) return undefined;
    const effective = this.moveInMemory(provider, id, position);
    this.persist();
    return effective;
  }

  /** Forget that a source was removed on purpose, so it can seed again. */
  clearSuppression(provider: string, source: string): void {
    const list = this.state.suppressedSources[provider];
    if (!list?.includes(source)) return;
    this.state.suppressedSources[provider] = list.filter((item) => item !== source);
    this.persist();
  }

  /** Replace an entry's token pair after a refresh. */
  setTokens(
    provider: string,
    id: string,
    tokens: { accessToken: string; refreshToken?: string; expiresAtMs?: number; idToken?: string },
  ): boolean {
    const entry = this.get(provider, id);
    if (!entry) return false;
    entry.accessToken = tokens.accessToken;
    if (tokens.idToken) entry.idToken = tokens.idToken;
    if (tokens.refreshToken) entry.refreshToken = tokens.refreshToken;
    if (tokens.expiresAtMs !== undefined) entry.expiresAtMs = tokens.expiresAtMs;
    this.persist();
    return true;
  }

  findBySource(provider: string, source: string): PooledCredential | undefined {
    return this.state.credentialPool[provider]?.find((entry) => entry.source === source);
  }

  setLabel(provider: string, id: string, label: string): void {
    const entry = this.get(provider, id);
    const next = label.trim().slice(0, 200);
    if (!entry || !next || entry.label === next) return;
    entry.label = next;
    this.persist();
  }

  /**
   * Record the account's email. A label that is still `defaultLabel` (the generic name the pool
   * gave it) becomes the email; a name the person chose is kept.
   */
  setEmail(provider: string, id: string, email: string, defaultLabel?: RegExp): void {
    const entry = this.get(provider, id);
    const next = email.trim().slice(0, 320);
    if (!entry || !next.includes("@")) return;
    const relabel = defaultLabel?.test(entry.label) === true && entry.label !== next;
    if (entry.email === next && !relabel) return;
    entry.email = next;
    if (relabel) entry.label = next.slice(0, 200);
    this.persist();
  }

  /** Remember whether the pool is what keeps this entry's connection off. */
  setHeldOff(provider: string, id: string, heldOff: boolean): void {
    const entry = this.get(provider, id);
    if (!entry || (entry.heldOff ?? false) === heldOff) return;
    if (heldOff) entry.heldOff = true;
    else delete entry.heldOff;
    this.persist();
  }

  /** The entry served last, which round-robin continues from. */
  cursorOf(provider: string): string | undefined {
    return this.state.cursors[provider];
  }

  setStrategy(provider: string, strategy: PoolStrategy): void {
    this.state.strategies[provider] = strategy;
    this.persist();
  }

  setAdoptExternalLogins(value: boolean): void {
    this.state.adoptExternalLogins = value;
    // Turning adoption off removes the copy, so the next time asks again.
    if (!value) this.state.keychainCopyAllowed = false;
    this.persist();
  }

  keychainCopyAllowed(): boolean {
    return this.state.adoptExternalLogins && this.state.keychainCopyAllowed;
  }

  /** The person read the warning and allowed the copy. Needs adoption to be on. */
  allowKeychainCopy(): void {
    if (!this.state.adoptExternalLogins) return;
    this.state.keychainCopyAllowed = true;
    this.persist();
  }

  /** Clear status, benches and model cooldowns for one entry or the pool. */
  resetStatus(provider: string, id?: string): number {
    let cleared = 0;
    const at = this.now();
    for (const entry of this.state.credentialPool[provider] ?? []) {
      if (id && entry.id !== id) continue;
      entry.lastStatus = "ok";
      entry.statusClearedAt = at;
      delete entry.exhaustedUntil;
      delete entry.lastErrorCode;
      delete entry.lastErrorReason;
      delete entry.lastStatusAt;
      entry.modelCooldowns = {};
      cleared += 1;
    }
    if (cleared) this.persist();
    return cleared;
  }

  /**
   * Bench an entry after a failure and return the next one to use.
   * A model-scoped bench touches only that model's cooldown.
   * A `dead` entry leaves rotation until `resetStatus` or a fresh sign-in.
   */
  markFailure(input: {
    provider: string;
    id: string;
    bench: PoolBench;
    model?: string;
    statusCode?: number;
    /** Entry ids already tried for this request. */
    exclude?: ReadonlySet<string>;
  }): PooledCredential | undefined {
    const entry = this.get(input.provider, input.id);
    if (!entry) return undefined;
    const at = this.now();
    entry.lastErrorReason = input.bench.reason;
    if (input.statusCode !== undefined) entry.lastErrorCode = input.statusCode;
    if (input.bench.status === "dead") {
      entry.lastStatus = "dead";
      entry.lastStatusAt = at;
      delete entry.exhaustedUntil;
    } else if (input.bench.scope === "model" && input.model) {
      entry.modelCooldowns[input.model] = {
        until: at + (input.bench.ttlMs ?? 0),
        reason: input.bench.reason,
        ...(input.statusCode !== undefined ? { statusCode: input.statusCode } : {}),
      };
    } else {
      entry.lastStatus = "exhausted";
      entry.lastStatusAt = at;
      entry.exhaustedUntil = at + (input.bench.ttlMs ?? 0);
    }
    this.persist();
    const exclude = new Set(input.exclude ?? []);
    exclude.add(entry.id);
    // No recovery when selection hands back the entry that just failed.
    const next = this.pick(input.provider, { model: input.model, exclude });
    return next && next.id !== entry.id ? next : undefined;
  }

  /** A request succeeded: clear a transient bench so the entry is eligible again. */
  recordSuccess(provider: string, id: string, model?: string): void {
    const entry = this.get(provider, id);
    if (!entry || entry.lastStatus === "dead") return;
    let changed = false;
    if (entry.lastStatus === "exhausted") {
      entry.lastStatus = "ok";
      delete entry.exhaustedUntil;
      changed = true;
    }
    if (model && entry.modelCooldowns[model]) {
      delete entry.modelCooldowns[model];
      changed = true;
    }
    if (changed) this.persist();
  }

  // ---- internals -------------------------------------------------------------------------

  private newId(): string {
    for (;;) {
      const id = randomBytes(4).toString("hex").slice(0, 6);
      const taken = Object.values(this.state.credentialPool).some((list) =>
        list.some((entry) => entry.id === id),
      );
      if (!taken) return id;
    }
  }

  private renumber(provider: string): void {
    this.list(provider).forEach((entry, index) => {
      entry.priority = index;
    });
  }

  private moveInMemory(provider: string, id: string, position: number): number {
    const ordered = this.list(provider);
    const from = ordered.findIndex((entry) => entry.id === id);
    const [moved] = ordered.splice(from, 1);
    const to = Math.max(0, Math.min(position, ordered.length));
    ordered.splice(to, 0, moved);
    ordered.forEach((entry, index) => {
      entry.priority = index;
    });
    return to;
  }

  /** Borrowed rows keep metadata only; their token is read from its owner. */
  private sanitized(): PoolFile {
    const copy = structuredClone(this.state);
    for (const entries of Object.values(copy.credentialPool))
      for (const entry of entries)
        if (isBorrowedSource(entry.source)) {
          delete entry.accessToken;
          delete entry.refreshToken;
          delete entry.expiresAtMs;
          delete entry.idToken;
        }
    return copy;
  }

  private persistedHas(provider: string, id: string): boolean {
    if (this.persistDisabled) return true;
    try {
      const parsed = PoolFileSchema.safeParse(JSON.parse(readFileSync(this.file, "utf8")));
      return (
        parsed.success && (parsed.data.credentialPool[provider] ?? []).some((e) => e.id === id)
      );
    } catch {
      return false;
    }
  }

  private load(): void {
    if (!existsSync(this.file)) return;
    keepExistingFilePrivate(this.file);
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(this.file, "utf8"));
    } catch {
      this.keepAside();
      return;
    }
    const version = (raw as { schemaVersion?: unknown } | null)?.schemaVersion;
    if (typeof version === "number" && version > 1) {
      this.persistDisabled = true;
      return;
    }
    const parsed = PoolFileSchema.safeParse(raw);
    if (parsed.success) this.state = parsed.data;
    else this.keepAside();
  }

  private keepAside(): void {
    try {
      writePrivateFileAtomicSync(
        `${this.file}.corrupt-${this.now()}`,
        readFileSync(this.file, "utf8"),
        { keepPrivate: true },
      );
    } catch {
      this.persistDisabled = true;
    }
  }

  private persist(): void {
    if (this.persistDisabled) return;
    writePrivateFileAtomicSync(this.file, `${JSON.stringify(this.sanitized(), null, 2)}\n`, {
      keepPrivate: true,
    });
  }
}
