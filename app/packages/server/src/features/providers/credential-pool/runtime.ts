import { resolveHomeFolder } from "../../../server/home-folder.js";
import path from "node:path";
import type {
  PoolConnectionSummary,
  ProviderAuthChangedMessage,
} from "@getpaseo/protocol/credential-pool";
import {
  CLAUDE_LOGIN_DIAGNOSTIC_CODES,
  type ClaudeLoginDiagnosticCode,
} from "@getpaseo/protocol/errors";
import type { Logger } from "pino";
import { AccountRoom, createAccountRoomReader, type RoomTarget } from "./account-room.js";
import {
  ClaudeCodeKeychain,
  claudeCodeKeychainService,
  type KeychainPort,
} from "./claude-keychain.js";
import { DirectProviderKeys, ProviderConnections } from "../provider-keys/index.js";
import {
  configuredSubscriptionCopy,
  copySignedIn,
  refreshCopySignIn,
  type SubscriptionCopy,
} from "../provider-copies/index.js";
import { keepCopyFolders } from "../provider-copies/removal.js";
import { readClaudeCodeLogin, type ExternalEnv } from "./external-credentials.js";
import {
  defaultLoginLabelPattern,
  fetchAnthropicAccountEmail,
  labelFromToken,
  type FetchLike,
  type GetLike,
} from "./oauth.js";
import { CredentialPool } from "./pool.js";
import {
  POOL_ACCOUNT_PREFIX,
  POOL_KEY_PREFIX,
  deleteProjectedLogin,
  projectPool,
  resolveCredential,
  type ProfileStore,
} from "./projection.js";
import type { PoolBench } from "./failure-policy.js";
import type { PoolConnectionBridge, PoolConnectionHealth, PoolCooling } from "./bridge.js";
import { rankConnections, type RankedConnection } from "./ranking.js";
import { reconcilePool, type PoolConnection } from "./reconcile.js";
import { refreshPoolEntry, saveUnsavedClaudeCodeLogin } from "./refresh.js";
import { seedPool } from "./seed.js";

/**
 * The host-owned pool: opens the file, seeds and prunes it, refreshes OAuth
 * logins ahead of expiry, and projects entries into saved connections a vendor CLI can launch.
 * It owns one timer and disposes it.
 */
export interface CredentialPoolRuntimeOptions extends Omit<ExternalEnv, "keychain"> {
  /** The macOS Keychain. Given on a Mac only. */
  keychainPort?: KeychainPort;
  /** Directory the pool file lives in (the host home). */
  home: string;
  paseoHome: string;
  store: ProfileStore;
  logger: Pick<Logger, "warn" | "debug">;
  fetch?: FetchLike;
  /** Reads a login's account email (`GET`). Defaults to the global fetch. */
  profileFetch?: GetLike;
  /** Asks a vendor how much of an account's limits is left (owner-approved 2026-11-29). */
  usageFetch?: typeof globalThis.fetch;
  now?: () => number;
  tickMs?: number;
}

/** Refresh when the access token has under five minutes left. */
const REFRESH_SKEW_MS = 5 * 60_000;

/** The pool names these two natives by their service; the others keep the agent's name. */
const POOL_PROVIDER_FOR_NATIVE: Readonly<Record<string, string>> = {
  claude: "anthropic",
  codex: "openai-codex",
};

/** Saved keys for the same two agents are keyed by their model service. */
const POOL_PROVIDER_FOR_KEY: Readonly<Record<string, string>> = {
  claude: "anthropic",
  codex: "openai",
};

export class CredentialPoolRuntime implements PoolConnectionBridge {
  readonly pool: CredentialPool;
  private timer: ReturnType<typeof setInterval> | undefined;
  private running: Promise<void> | undefined;
  private disposed = false;
  private readonly now: () => number;
  /** So an unreadable sign-in is reported when it starts, not on every pass. */
  private loginUnreadable = false;
  readonly report = (code: ClaudeLoginDiagnosticCode): void => {
    this.options.logger.warn({ code }, "credential_pool.claude_login");
  };
  /** Entries `fillEmails` has asked about this run. */
  private readonly emailTried = new Set<string>();
  private readonly room: AccountRoom;
  private readonly keychain: ClaudeCodeKeychain | undefined;

  constructor(private readonly options: CredentialPoolRuntimeOptions) {
    this.now = options.now ?? Date.now;
    this.pool = new CredentialPool({ home: options.home, now: this.now });
    this.room = new AccountRoom({
      read: createAccountRoomReader(options.usageFetch ? { fetch: options.usageFetch } : {}),
      now: this.now,
    });
    this.keychain = options.keychainPort
      ? new ClaudeCodeKeychain({
          port: options.keychainPort,
          service: claudeCodeKeychainService(options),
          adopting: () => this.pool.adoptsExternalLogins(),
          allowed: () => this.pool.keychainCopyAllowed(),
          now: this.now,
        })
      : undefined;
  }

  /** Last health pushed per `provider/entry`, so only a change is announced. */
  private readonly announcedHealth = new Map<string, "healthy" | "stale">();
  private readonly healthListeners = new Set<
    (message: ProviderAuthChangedMessage["payload"]) => void
  >();

  /**
   * Live sign-in health. Based on Hermes Agent hermes_cli/provider_auth_monitor.py at
   * NousResearch/hermes-agent 7c55a190c (MIT, Copyright (c) 2025 Nous Research): announce when a
   * sign-in that was working can no longer refresh, and when it works again. Not told on first
   * sight of a healthy sign-in, and never carries a token.
   */
  onAuthHealth(listener: (change: ProviderAuthChangedMessage["payload"]) => void): () => void {
    this.healthListeners.add(listener);
    return () => this.healthListeners.delete(listener);
  }

  /** Announces the health changes since the last look. Safe to call after any pool change. */
  announceAuthHealth(): void {
    const seen = new Set<string>();
    for (const provider of this.pool.providers()) {
      for (const entry of this.pool.list(provider)) {
        if (entry.authType !== "oauth") continue;
        const key = `${provider}/${entry.id}`;
        seen.add(key);
        const status = entry.lastStatus === "dead" ? "stale" : "healthy";
        const before = this.announcedHealth.get(key);
        this.announcedHealth.set(key, status);
        // A healthy sign-in seen for the first time is not news.
        if (before === status || (before === undefined && status === "healthy")) continue;
        const change = {
          provider,
          entryId: entry.id,
          label: entry.label,
          status,
          ...(status === "stale" && entry.lastErrorReason ? { reason: entry.lastErrorReason } : {}),
          checkedAt: this.now(),
        } satisfies ProviderAuthChangedMessage["payload"];
        for (const listener of this.healthListeners) {
          try {
            listener(change);
          } catch {
            // one listener must not stop the others
          }
        }
      }
    }
    for (const key of this.announcedHealth.keys())
      if (!seen.has(key)) this.announcedHealth.delete(key);
  }

  /** Ask the Keychain again if the last answer is old, or at once with `fresh`. */
  async refreshKeychain(fresh = false): Promise<void> {
    await this.keychain?.refresh(fresh);
  }

  /** Whether the person still has to allow the Keychain copy; undefined when it does not arise. */
  keychainCopy(): "needs-approval" | "allowed" | undefined {
    if (!this.keychain) return undefined;
    if (this.pool.keychainCopyAllowed()) return "allowed";
    // With adoption off nothing is asked, and the person is warned before turning it on.
    if (!this.pool.adoptsExternalLogins()) return "needs-approval";
    return this.keychain.snapshot().status === "missing" ? undefined : "needs-approval";
  }

  start(): void {
    if (this.timer || this.disposed) return;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), this.options.tickMs ?? 60_000);
    this.timer.unref?.();
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  /** One pass. Overlapping calls share the pass already running. */
  tick(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.running ??= this.pass()
      .catch((error: unknown) => {
        // The message can carry provider text; log the kind only.
        this.options.logger.warn(
          { error: error instanceof Error ? error.name : "unknown" },
          "credential_pool.pass_failed",
        );
      })
      .finally(() => {
        this.running = undefined;
      });
    return this.running;
  }

  /** The pool entry behind a saved connection (projected or mirrored), or undefined. */
  private entryForConnection(providerId: string) {
    const prefix = [POOL_ACCOUNT_PREFIX, POOL_KEY_PREFIX].find((item) =>
      providerId.startsWith(item),
    );
    const entryId = prefix ? providerId.slice(prefix.length) : undefined;
    for (const provider of this.pool.providers()) {
      const entry = entryId
        ? this.pool.get(provider, entryId)
        : this.pool.list(provider).find((item) => item.connectionId === providerId);
      if (entry) return { provider, entry };
    }
    return undefined;
  }

  async refresh(providerId: string): Promise<boolean> {
    const found = this.entryForConnection(providerId);
    // A mirrored login holds no tokens here: its CLI owns the refresh.
    if (!found || found.entry.authType !== "oauth" || found.entry.connectionId) return false;
    const credential = resolveCredential(this.pool, found.entry, this.externalEnv);
    const outcome = await refreshPoolEntry(this.pool, found.provider, found.entry.id, {
      ...this.externalEnv,
      home: this.options.home,
      fetch: this.fetchImpl,
      now: this.now,
      report: this.report,
      ...(credential ? { failedAccessToken: credential.accessToken } : {}),
    });
    this.projectNow();
    this.announceAuthHealth();
    return outcome.kind === "refreshed" || outcome.kind === "adopted";
  }

  recordBench(providerId: string, bench: PoolBench, model?: string): boolean {
    const found = this.entryForConnection(providerId);
    if (!found) return false;
    this.pool.markFailure({
      provider: found.provider,
      id: found.entry.id,
      bench,
      ...(model ? { model } : {}),
    });
    // A dead login must stop being offered right away, not on the next pass.
    if (bench.status === "dead") this.projectNow();
    this.announceAuthHealth();
    return true;
  }

  service(providerId: string): string | undefined {
    return this.entryForConnection(providerId)?.provider;
  }

  health(providerId: string, model?: string): PoolConnectionHealth | undefined {
    const found = this.entryForConnection(providerId);
    if (!found) return undefined;
    if (found.entry.lastStatus === "dead") return "dead";
    return this.pool.isAvailable(found.entry, model) ? "ready" : "cooling";
  }

  cooling(providerId: string, model?: string): PoolCooling | null | undefined {
    const entry = this.entryForConnection(providerId)?.entry;
    if (!entry) return undefined;
    if (entry.lastStatus === "dead")
      return { until: Number.POSITIVE_INFINITY, reason: entry.lastErrorReason };
    const marks: PoolCooling[] = [];
    if (entry.lastStatus === "exhausted" && entry.exhaustedUntil !== undefined)
      marks.push({ until: entry.exhaustedUntil, reason: entry.lastErrorReason });
    const modelMark = model ? entry.modelCooldowns[model] : undefined;
    if (modelMark) marks.push({ until: modelMark.until, reason: modelMark.reason });
    const now = this.now();
    const [longest] = marks.filter((mark) => mark.until > now).sort((a, b) => b.until - a.until);
    return longest ?? null;
  }

  rank(providerIds: readonly string[], currentId: string): string[] | null {
    const held: RankedConnection[] = [];
    const others: string[] = [];
    for (const connectionId of providerIds) {
      const found = this.entryForConnection(connectionId);
      if (found) held.push({ connectionId, entry: found.entry });
      else others.push(connectionId);
    }
    if (!held.length) return null;
    const strategyOf = (provider: string) => this.pool.strategyOf(provider);
    return [...rankConnections({ connections: held, currentId, strategyOf }), ...others];
  }

  /**
   * Ask how much room each sign-in has, for `startOrder`. Only providers on the default strategy
   * with two or more sign-ins that could serve now are asked.
   */
  async refreshRoom(): Promise<void> {
    const connections = this.connectionSummaries();
    const targets: RoomTarget[] = [];
    const known = new Set<string>();
    for (const [provider, native] of [
      ["anthropic", "claude"],
      ["openai-codex", "codex"],
    ] as const) {
      if (this.pool.strategyOf(provider) !== "fill_first") continue;
      const serving = this.pool.list(provider).flatMap((entry) => {
        if (entry.authType !== "oauth" || !this.pool.isAvailable(entry)) return [];
        const connectionId = this.connectionIdFor(provider, entry.id);
        if (!connectionId || connections.get(connectionId)?.enabled === false) return [];
        return [connectionId];
      });
      if (serving.length < 2) continue;
      for (const connectionId of serving) {
        known.add(connectionId);
        const home =
          this.providerCopies().get(connectionId)?.home ??
          path.join(resolveHomeFolder(this.options.paseoHome, `${native}-accounts`), connectionId);
        targets.push({ connectionId, provider, home });
      }
    }
    this.room.retain(known);
    await this.room.refresh(targets);
  }

  /**
   * The order a new chat should try this computer's connections in: sign-ins before keys, each
   * provider by its own strategy (the default one puts the sign-in with the most room first), and
   * entries that cannot serve now after those that can.
   */
  startOrder(): string[] {
    const signedOut = new Set(
      [...this.providerCopies()].flatMap(([id, copy]) => (copySignedIn(copy) ? [] : [id])),
    );
    const groups = this.pool.providers().map((provider) => {
      const held = this.pool.list(provider).flatMap((entry) => {
        const connectionId = this.connectionIdFor(provider, entry.id);
        return connectionId ? [{ connectionId, entry }] : [];
      });
      const cursor = this.pool.cursorOf(provider);
      const ranked = rankConnections({
        connections: held,
        currentId: (cursor && this.connectionIdFor(provider, cursor)) || "",
        strategyOf: (name) => this.pool.strategyOf(name),
        roomOf: (connectionId) => this.room.get(connectionId),
      });
      const ready = new Set(
        held
          .filter((item) => this.pool.isAvailable(item.entry) && !signedOut.has(item.connectionId))
          .map((item) => item.connectionId),
      );
      return {
        keysOnly: held.every((item) => item.entry.authType !== "oauth"),
        ready: ranked.filter((id) => ready.has(id)),
        waiting: ranked.filter((id) => !ready.has(id)),
      };
    });
    groups.sort((left, right) => Number(left.keysOnly) - Number(right.keysOnly));
    return [...groups.flatMap((group) => group.ready), ...groups.flatMap((group) => group.waiting)];
  }

  recordSuccess(providerId: string, model?: string): void {
    const found = this.entryForConnection(providerId);
    if (!found) return;
    this.pool.recordSuccess(found.provider, found.entry.id, model);
    this.pool.commit(found.provider, found.entry.id);
  }

  /** Every saved connection the host has, keyed by id, as the pool list presents it. */
  connectionSummaries(): Map<string, PoolConnectionSummary> {
    const store = this.options.store;
    const summaries = new Map<string, PoolConnectionSummary>();
    for (const key of new DirectProviderKeys(store).list())
      summaries.set(key.id, {
        id: key.id,
        provider: key.provider,
        kind: "key",
        enabled: key.enabled,
        cliSignIn: false,
      });
    const accounts = new ProviderConnections(store, this.options.paseoHome).execute({
      operation: "list-accounts",
      catalogVersion: 3,
    }).entries;
    for (const account of accounts)
      summaries.set(account.id, {
        id: account.id,
        provider: account.provider,
        kind: "account",
        enabled: account.enabled,
        cliSignIn: !account.id.startsWith(POOL_ACCOUNT_PREFIX),
        ...("copiedLogin" in account && account.copiedLogin ? { copiedLogin: true } : {}),
      });
    for (const [id, copy] of this.providerCopies())
      summaries.set(id, {
        id,
        provider: copy.provider,
        kind: "account",
        enabled: store.get().providers[id]?.enabled !== false,
        cliSignIn: true,
        providerCopy: true,
        // A home named in the copy's `env` is the person's own folder and is left alone.
        ownsSignInFolder:
          copy.home === path.join(path.resolve(this.options.paseoHome), "providers", id),
      });
    return summaries;
  }

  /** Provider copies that are accounts of their own, by provider id. */
  private providerCopies(): Map<string, SubscriptionCopy> {
    const copies = new Map<string, SubscriptionCopy>();
    for (const [id, config] of Object.entries(this.options.store.get().providers ?? {})) {
      const copy = configuredSubscriptionCopy(this.options.paseoHome, id, config);
      if (copy) copies.set(id, copy);
    }
    return copies;
  }

  /** Read which copies are signed in, before anything that depends on it. */
  async refreshCopies(): Promise<void> {
    await Promise.all([...this.providerCopies().values()].map(refreshCopySignIn));
  }

  /**
   * Copies to mirror: signed in now, or already listed, so a sign-out keeps the account's place in
   * the order until the copy itself is removed.
   */
  private mirroredCopies(): PoolConnection[] {
    return [...this.providerCopies()].flatMap(([id, copy]) => {
      const provider = POOL_PROVIDER_FOR_NATIVE[copy.provider];
      const listed = this.pool.list(provider).some((entry) => entry.connectionId === id);
      if (!listed && !copySignedIn(copy)) return [];
      return [
        {
          connectionId: id,
          provider,
          label: this.options.store.get().providers[id]?.label ?? id,
          authType: "oauth" as const,
          source: "manual:oauth",
        },
      ];
    });
  }

  /** The saved connection an entry launches from. */
  connectionIdFor(provider: string, entryId: string): string | undefined {
    const entry = this.pool.get(provider, entryId);
    if (!entry) return undefined;
    if (entry.connectionId) return entry.connectionId;
    return `${entry.authType === "oauth" ? POOL_ACCOUNT_PREFIX : POOL_KEY_PREFIX}${entry.id}`;
  }

  /** Move the folder of the copy behind an entry aside, so removing the entry keeps it. */
  async keepCopyFolder(provider: string, entryId: string): Promise<void> {
    const copyId = this.pool.get(provider, entryId)?.connectionId;
    if (!copyId) return;
    await keepCopyFolders(this.options.paseoHome, this.options.store.get().providers, [copyId]);
  }

  /**
   * Remove an entry and the saved connection behind it. A mirrored connection left in place would
   * be added back on the next pass.
   */
  removeAccount(provider: string, entryId: string): boolean {
    const mirrored = this.pool.get(provider, entryId)?.connectionId;
    if (!this.pool.removeEntry(provider, entryId)) return false;
    if (mirrored) this.options.store.patch({ removeProviders: [mirrored] });
    this.projectNow();
    return true;
  }

  /**
   * Give a signed-in provider copy the place of a saved login. Nothing changes unless the copy
   * holds a sign-in. `keepOld` leaves the old login right after it, for a conversation still on it.
   */
  replaceAccount(
    provider: string,
    entryId: string,
    copyId: string,
    keepOld: boolean,
  ): "replaced" | "not-signed-in" | "not-replaceable" {
    const copy = this.providerCopies().get(copyId);
    if (!copy || POOL_PROVIDER_FOR_NATIVE[copy.provider] !== provider) return "not-replaceable";
    if (!copySignedIn(copy)) return "not-signed-in";
    this.mirrorNow();
    const list = this.pool.list(provider);
    const to = list.findIndex((entry) => entry.id === entryId);
    const from = list.findIndex((entry) => entry.connectionId === copyId);
    if (from < 0) return "not-replaceable";
    // Already replaced: the sign-in sheet may report success more than once.
    if (to < 0) return "replaced";
    const old = list[to];
    if (old.source !== "manual:oauth") return "not-replaceable";
    if (old.connectionId && this.providerCopies().has(old.connectionId)) return "not-replaceable";
    if (from > to) this.pool.moveEntry(provider, list[from].id, to);
    if (!keepOld) this.removeAccount(provider, entryId);
    return "replaced";
  }

  /**
   * A saved connection was removed from its own list: drop its entry so it is not recreated.
   * A projected login loses its token files; the CLI's session files stay.
   */
  forgetConnection(providerId: string): void {
    const found = this.entryForConnection(providerId);
    if (!found) return;
    this.pool.removeEntry(found.provider, found.entry.id);
    if (providerId.startsWith(POOL_ACCOUNT_PREFIX))
      deleteProjectedLogin(this.options.paseoHome, found.entry.id);
  }

  /** List a connection saved through its own flow now, without waiting for the next pass. */
  mirrorNow(): void {
    try {
      this.pool.reload();
      reconcilePool(this.pool, this.mirroredConnections());
    } catch (error) {
      // The save already succeeded; the next pass tries again.
      this.options.logger.warn(
        { error: error instanceof Error ? error.name : "unknown" },
        "credential_pool.mirror_failed",
      );
    }
  }

  /**
   * A key the pool projected was replaced through the saved-key flow. The pool holds the
   * original, so it has to take the new one or the next projection writes the old key back.
   */
  replaceKey(providerId: string, apiKey: string): void {
    const found = this.entryForConnection(providerId);
    if (!found || found.entry.connectionId || found.entry.authType !== "api_key") return;
    // An environment key belongs to its variable; the pool only reads it.
    if (found.entry.source.startsWith("env:")) return;
    this.pool.setTokens(found.provider, found.entry.id, { accessToken: apiKey });
  }

  /** The person verified the account or replaced its key: it may serve requests again. */
  reconnected(providerId: string): void {
    const found = this.entryForConnection(providerId);
    if (!found) return;
    this.pool.resetStatus(found.provider, found.entry.id);
    this.projectNow();
  }

  renamed(providerId: string, label: string): void {
    const found = this.entryForConnection(providerId);
    if (found) this.pool.setLabel(found.provider, found.entry.id, label);
  }

  /** Project the pool into saved connections now, after an owner change. */
  projectNow(): void {
    projectPool({
      pool: this.pool,
      store: this.options.store,
      paseoHome: this.options.paseoHome,
      ...this.externalEnv,
      now: this.now,
    });
  }

  get homeDirectory(): string {
    return this.options.home;
  }

  get externalEnv(): ExternalEnv {
    const { env, homeDir } = this.options;
    return { env, homeDir, ...(this.keychain ? { keychain: this.keychain } : {}) };
  }

  get fetchImpl(): FetchLike {
    return this.options.fetch ?? (globalThis.fetch as unknown as FetchLike);
  }

  get profileFetchImpl(): GetLike {
    return this.options.profileFetch ?? (globalThis.fetch as unknown as GetLike);
  }

  /**
   * Name logins added before the pool read account emails. Each entry is asked once per host run;
   * a found email replaces the generic name only, never one the person chose.
   */
  async fillEmails(): Promise<void> {
    for (const provider of ["anthropic", "openai-codex"] as const) {
      const generic = defaultLoginLabelPattern(provider);
      for (const entry of this.pool.list(provider)) {
        if (entry.authType !== "oauth" || entry.connectionId || entry.email) continue;
        if (this.emailTried.has(entry.id)) continue;
        this.emailTried.add(entry.id);
        let email: string | undefined;
        if (provider === "openai-codex") {
          // Codex tokens carry the email; no request is needed.
          email = labelFromToken(entry.idToken ?? entry.accessToken ?? "");
        } else if (generic.test(entry.label)) {
          const credential = resolveCredential(this.pool, entry, this.externalEnv);
          if (credential)
            email = await fetchAnthropicAccountEmail(credential.accessToken, {
              fetch: this.profileFetchImpl,
            });
        }
        if (email) this.pool.setEmail(provider, entry.id, email, generic);
      }
    }
  }

  private reportUnreadableLogin(): void {
    const adopt = this.pool.adoptsExternalLogins();
    const unreadable = readClaudeCodeLogin({ ...this.externalEnv, adopt }).status === "unreadable";
    if (unreadable && !this.loginUnreadable) this.report(CLAUDE_LOGIN_DIAGNOSTIC_CODES.UNREADABLE);
    this.loginUnreadable = unreadable;
  }

  private mirroredConnections(): PoolConnection[] {
    const store = this.options.store;
    const keys = new DirectProviderKeys(store)
      .list()
      .filter((entry) => !entry.id.startsWith(POOL_KEY_PREFIX))
      .map((entry) => ({
        connectionId: entry.id,
        provider: POOL_PROVIDER_FOR_KEY[entry.provider] ?? entry.provider,
        label: entry.name,
        authType: "api_key" as const,
        source: "manual",
      }));
    const accounts = new ProviderConnections(store, this.options.paseoHome)
      .execute({ operation: "list-accounts", catalogVersion: 3 })
      .entries.filter((entry) => !entry.id.startsWith(POOL_ACCOUNT_PREFIX))
      .map((entry) => ({
        connectionId: entry.id,
        provider: POOL_PROVIDER_FOR_NATIVE[entry.provider] ?? entry.provider,
        label: entry.name,
        authType: "oauth" as const,
        source: "manual:oauth",
      }));
    return [...keys, ...accounts, ...this.mirroredCopies()];
  }

  private async pass(): Promise<void> {
    const { pool } = this;
    pool.reload();
    const fetchImpl = this.options.fetch ?? (globalThis.fetch as unknown as FetchLike);
    await this.refreshKeychain();
    await saveUnsavedClaudeCodeLogin(pool, {
      ...this.externalEnv,
      home: this.options.home,
      fetch: fetchImpl,
      now: this.now,
      report: this.report,
    });
    seedPool(pool, this.externalEnv);
    this.reportUnreadableLogin();
    await this.refreshCopies();
    reconcilePool(pool, this.mirroredConnections());
    for (const provider of pool.providers()) {
      for (const entry of pool.list(provider)) {
        if (entry.authType !== "oauth" || entry.lastStatus === "dead" || entry.connectionId)
          continue;
        const credential = resolveCredential(pool, entry, this.externalEnv);
        if (!credential?.refreshToken) continue;
        if (!credential.expiresAtMs || credential.expiresAtMs - this.now() > REFRESH_SKEW_MS)
          continue;
        await refreshPoolEntry(pool, provider, entry.id, {
          ...this.externalEnv,
          home: this.options.home,
          fetch: fetchImpl,
          now: this.now,
          report: this.report,
          failedAccessToken: credential.accessToken,
        });
      }
    }
    await this.fillEmails();
    projectPool({
      pool,
      store: this.options.store,
      paseoHome: this.options.paseoHome,
      ...this.externalEnv,
      now: this.now,
    });
    this.announceAuthHealth();
  }
}
