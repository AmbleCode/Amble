import { randomUUID } from "node:crypto";
import type {
  PoolEntrySummary,
  ProviderPoolRequest,
  ProviderPoolResponse,
} from "@getpaseo/protocol/credential-pool";
import { importHermesPool, previewHermesImport } from "./hermes-import.js";
import {
  codexAccountFingerprint,
  fetchAnthropicAccountEmail,
  finishAnthropicPkce,
  labelFromToken,
  numberedLoginLabel,
  pollCodexDeviceLogin,
  startAnthropicPkce,
  startCodexDeviceLogin,
  type AnthropicPkceStart,
  type CodexDeviceStart,
} from "./oauth.js";
import { CredentialNotSavedError, isBorrowedSource } from "./pool.js";
import { refreshPoolEntry } from "./refresh.js";
import type { CredentialPoolRuntime } from "./runtime.js";
import { seedPool } from "./seed.js";
import type { PooledCredential } from "./types.js";

/**
 * Executes the `provider.pool.request` operations (`add|list|remove|priority|
 * reset|refresh`). Responses are metadata only: no stored token is ever returned.
 */
const FLOW_TTL_MS = 15 * 60_000;
const MAX_FLOWS = 10;

type Flow =
  | { kind: "anthropic"; start: AnthropicPkceStart; expiresAt: number }
  | { kind: "codex"; start: CodexDeviceStart; expiresAt: number };

type Extra = Partial<ProviderPoolResponse["payload"]>;

export interface CredentialPoolServiceOptions {
  runtime: CredentialPoolRuntime;
  hermesHome?: string;
  now?: () => number;
  /** Whether a saved agent still uses this connection. */
  isAccountInUse?: (connectionId: string) => Promise<boolean>;
  /**
   * Whether anything saved names this account: conversations, schedules, Bots, profiles or
   * settings. Sign in again keeps the old login while it does.
   */
  isAccountReferenced?: (connectionId: string) => Promise<boolean>;
}

/** What the asking client can do. */
export interface PoolClient {
  /** It tells the person that removing a copy deletes its folder. */
  clientShowsDeletion: boolean;
}

export class CredentialPoolService {
  private readonly flows = new Map<string, Flow>();
  private readonly now: () => number;

  constructor(private readonly options: CredentialPoolServiceOptions) {
    this.now = options.now ?? Date.now;
  }

  get runtime(): CredentialPoolRuntime {
    return this.options.runtime;
  }

  async handle(msg: ProviderPoolRequest, client?: PoolClient): Promise<ProviderPoolResponse> {
    this.options.runtime.pool.reload();
    let extra: Extra = {};
    try {
      extra = await this.execute(msg, client);
    } catch (error) {
      extra = {
        diagnostic:
          error instanceof CredentialNotSavedError
            ? "The credential could not be saved. Check this computer's storage and try again."
            : "That change could not be made. Try again.",
      };
    }
    return {
      type: "provider.pool.response",
      payload: { requestId: msg.requestId, ...this.snapshot(), ...extra },
    };
  }

  private snapshot(): Pick<
    ProviderPoolResponse["payload"],
    | "entries"
    | "strategies"
    | "adoptExternalLogins"
    | "describesConnections"
    | "replacesAccounts"
    | "startOrder"
    | "keychainCopy"
  > {
    const { pool } = this.options.runtime;
    const entries: PoolEntrySummary[] = [];
    const connections = this.options.runtime.connectionSummaries();
    for (const provider of pool.providers()) {
      const list = pool.list(provider);
      for (const entry of list) {
        const id = this.options.runtime.connectionIdFor(provider, entry.id);
        const connection = id ? connections.get(id) : undefined;
        entries.push({ ...this.summarize(entry, list), ...(connection ? { connection } : {}) });
      }
    }
    const keychainCopy = this.options.runtime.keychainCopy();
    return {
      ...(keychainCopy ? { keychainCopy } : {}),
      entries,
      strategies: pool.strategyMap(),
      adoptExternalLogins: pool.adoptsExternalLogins(),
      describesConnections: true,
      replacesAccounts: true,
      startOrder: this.options.runtime.startOrder().slice(0, 1000),
    };
  }

  private summarize(entry: PooledCredential, siblings: PooledCredential[]): PoolEntrySummary {
    const now = this.now();
    const benched = Object.entries(entry.modelCooldowns)
      .filter(([, cooldown]) => cooldown.until > now)
      .map(([model]) => model);
    const twin = entry.accountFingerprint
      ? siblings.find(
          (other) =>
            other.id !== entry.id &&
            other.accountFingerprint === entry.accountFingerprint &&
            other.priority < entry.priority,
        )
      : undefined;
    const status =
      entry.lastStatus === "exhausted" && (entry.exhaustedUntil ?? 0) <= now
        ? "ok"
        : entry.lastStatus;
    return {
      id: entry.id,
      provider: entry.provider,
      label: entry.label,
      ...(entry.email ? { email: entry.email } : {}),
      authType: entry.authType,
      source: entry.source,
      priority: entry.priority,
      status,
      ...(status === "exhausted" && entry.exhaustedUntil
        ? { exhaustedUntil: entry.exhaustedUntil }
        : {}),
      ...(benched.length ? { benchedModels: benched.slice(0, 50) } : {}),
      requestCount: entry.requestCount,
      borrowed: isBorrowedSource(entry.source),
      ...(twin ? { duplicateOf: twin.id } : {}),
      ...(entry.lastErrorReason ? { lastErrorReason: entry.lastErrorReason } : {}),
    };
  }

  private async execute(msg: ProviderPoolRequest, client?: PoolClient): Promise<Extra> {
    const { runtime } = this.options;
    const { pool } = runtime;
    switch (msg.operation) {
      case "list":
        // A copy that just signed in is listed at once rather than on the next pass.
        await runtime.refreshCopies();
        runtime.mirrorNow();
        await runtime.refreshKeychain();
        // A new chat opening lists the pool; its start order uses each sign-in's room.
        // Without usage answers the saved order stands.
        await runtime.refreshRoom().catch(() => undefined);
        return {};
      case "add-key": {
        const duplicate = pool.list(msg.provider).some((entry) => entry.accessToken === msg.apiKey);
        if (duplicate) return { diagnostic: "This key is already saved for this provider." };
        pool.addEntry({
          provider: msg.provider,
          label: msg.label,
          authType: "api_key",
          source: "manual",
          accessToken: msg.apiKey,
          ...(msg.baseUrl ? { baseUrl: msg.baseUrl } : {}),
          ...(msg.priority !== undefined ? { priority: msg.priority } : {}),
        });
        runtime.projectNow();
        return {};
      }
      case "login-start":
        return this.loginStart(msg.provider);
      case "login-finish":
        return this.loginFinish(msg);
      case "remove":
        return this.remove(msg.provider, msg.id, client);
      case "replace":
        return this.replace(msg.provider, msg.id, msg.connectionId);
      case "move": {
        if (pool.moveEntry(msg.provider, msg.id, msg.position) === undefined)
          return { diagnostic: "This account is no longer in the pool." };
        return {};
      }
      case "reset": {
        pool.resetStatus(msg.provider, msg.id);
        runtime.projectNow();
        return {};
      }
      case "refresh": {
        const outcome = await refreshPoolEntry(pool, msg.provider, msg.id, {
          fetch: runtime.fetchImpl,
          home: runtime.homeDirectory,
          now: this.now,
          report: runtime.report,
          ...runtime.externalEnv,
        });
        runtime.projectNow();
        if (outcome.kind === "dead")
          return { diagnostic: "This sign-in was rejected. Sign in again." };
        if (outcome.kind === "benched")
          return { diagnostic: "The provider could not refresh this sign-in right now." };
        if (outcome.kind === "unavailable")
          return { diagnostic: "This account cannot be refreshed." };
        return {};
      }
      case "set-strategy":
        pool.setStrategy(msg.provider, msg.strategy);
        return {};
      case "set-adopt":
        return this.setAdopt(msg.enabled, msg.allowKeychainCopy === true);
      case "import-hermes":
        return this.importHermes(msg.apply);
    }
  }

  private async setAdopt(enabled: boolean, allowKeychainCopy: boolean): Promise<Extra> {
    const { runtime } = this.options;
    runtime.pool.setAdoptExternalLogins(enabled);
    if (enabled && allowKeychainCopy) runtime.pool.allowKeychainCopy();
    await runtime.refreshKeychain(true);
    // Turning it on seeds the logins; turning it off prunes the borrowed ones.
    seedPool(runtime.pool, runtime.externalEnv);
    runtime.projectNow();
    return {};
  }

  private async remove(
    provider: string,
    id: string,
    client: PoolClient | undefined,
  ): Promise<Extra> {
    const { runtime } = this.options;
    const connectionId = runtime.connectionIdFor(provider, id);
    // Saved keys have never had this guard; signed-in accounts always have.
    if (
      runtime.pool.get(provider, id)?.authType === "oauth" &&
      connectionId &&
      (await this.options.isAccountInUse?.(connectionId))
    )
      return { diagnostic: "Switch conversations using this account before removing it." };
    // A client that does not say it deletes the folder leaves it on disk.
    if (client?.clientShowsDeletion !== true) await runtime.keepCopyFolder(provider, id);
    if (!runtime.removeAccount(provider, id))
      return { diagnostic: "This account is no longer in the pool." };
    return {};
  }

  private async replace(provider: string, id: string, copyId: string): Promise<Extra> {
    const { runtime } = this.options;
    const connectionId = runtime.connectionIdFor(provider, id);
    const referenced = this.options.isAccountReferenced ?? this.options.isAccountInUse;
    const inUse = !!connectionId && ((await referenced?.(connectionId)) ?? false);
    await runtime.refreshCopies();
    const outcome = runtime.replaceAccount(provider, id, copyId, inUse);
    if (outcome === "not-signed-in")
      return { diagnostic: "The new sign-in did not finish, so nothing was replaced." };
    if (outcome === "not-replaceable")
      return { diagnostic: "This sign-in could not be replaced. The saved one is unchanged." };
    if (inUse && runtime.pool.get(provider, id))
      return {
        diagnostic:
          "The new sign-in took its place. Something saved still uses the old one, so it stays below until you remove it.",
      };
    return {};
  }

  private async loginStart(provider: "anthropic" | "openai-codex"): Promise<Extra> {
    const { runtime } = this.options;
    this.dropExpiredFlows();
    if (this.flows.size >= MAX_FLOWS)
      return { diagnostic: "Finish or wait out a sign-in before starting another." };
    const flowId = randomUUID();
    if (provider === "anthropic") {
      const start = startAnthropicPkce();
      this.flows.set(flowId, { kind: "anthropic", start, expiresAt: this.now() + FLOW_TTL_MS });
      return { login: { flowId, kind: "code", url: start.url } };
    }
    let start: CodexDeviceStart;
    try {
      start = await startCodexDeviceLogin({ fetch: runtime.fetchImpl });
    } catch {
      return { diagnostic: "The sign-in could not start. Check the connection and try again." };
    }
    this.flows.set(flowId, { kind: "codex", start, expiresAt: this.now() + FLOW_TTL_MS });
    return {
      login: {
        flowId,
        kind: "device",
        url: start.verificationUrl,
        userCode: start.userCode,
        intervalSeconds: start.intervalSeconds,
      },
    };
  }

  private async loginFinish(
    msg: Extract<ProviderPoolRequest, { operation: "login-finish" }>,
  ): Promise<Extra> {
    const { runtime } = this.options;
    const { pool } = runtime;
    this.dropExpiredFlows();
    const flow = this.flows.get(msg.flowId);
    if (!flow) return { diagnostic: "This sign-in expired. Start again." };
    const priority = msg.priority !== undefined ? { priority: msg.priority } : {};

    if (flow.kind === "anthropic") {
      if (!msg.code) return { diagnostic: "Paste the code shown after you approve the sign-in." };
      let tokens;
      try {
        tokens = await finishAnthropicPkce(msg.code, flow.start, {
          fetch: runtime.fetchImpl,
          now: this.now,
        });
      } catch {
        return { diagnostic: "The sign-in could not be completed. Check the code and try again." };
      }
      this.flows.delete(msg.flowId);
      // Anthropic access tokens are not JWTs: the email comes from the sign-in answer or the
      // account profile, as Claude Code reads it.
      const email =
        tokens.email ??
        (await fetchAnthropicAccountEmail(tokens.accessToken, {
          fetch: runtime.profileFetchImpl,
        }));
      pool.addEntry({
        provider: "anthropic",
        label: msg.label || email || numberedLoginLabel("anthropic", this.labels("anthropic")),
        ...(email ? { email } : {}),
        authType: "oauth",
        source: "manual:oauth",
        accessToken: tokens.accessToken,
        ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
        expiresAtMs: tokens.expiresAtMs,
        ...priority,
      });
      runtime.projectNow();
      return { loginStatus: "added" };
    }

    let tokens;
    try {
      tokens = await pollCodexDeviceLogin(flow.start, { fetch: runtime.fetchImpl, now: this.now });
    } catch {
      this.flows.delete(msg.flowId);
      return { diagnostic: "The sign-in could not be completed. Start again." };
    }
    if (!tokens) return { loginStatus: "pending" };
    this.flows.delete(msg.flowId);
    const fingerprint = codexAccountFingerprint(tokens);
    const email = labelFromToken(tokens.idToken ?? tokens.accessToken);
    pool.addEntry({
      provider: "openai-codex",
      label: msg.label || email || numberedLoginLabel("openai-codex", this.labels("openai-codex")),
      ...(email ? { email } : {}),
      authType: "oauth",
      source: "manual:oauth",
      accessToken: tokens.accessToken,
      ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
      ...(tokens.idToken ? { idToken: tokens.idToken } : {}),
      expiresAtMs: tokens.expiresAtMs,
      ...(fingerprint ? { accountFingerprint: fingerprint } : {}),
      ...priority,
    });
    runtime.projectNow();
    return { loginStatus: "added" };
  }

  private labels(provider: string): string[] {
    return this.options.runtime.pool.list(provider).map((entry) => entry.label);
  }

  private importHermes(apply: boolean): Extra {
    const { runtime } = this.options;
    const preview = previewHermesImport(this.options.hermesHome);
    if (!preview) return { hermes: { found: false } };
    if (!apply)
      return {
        hermes: {
          found: true,
          rows: preview.rows.length,
          skippedBorrowed: preview.skippedBorrowed,
          strategies: Object.keys(preview.strategies).length,
        },
      };
    const result = importHermesPool(runtime.pool, preview);
    runtime.projectNow();
    return {
      hermes: {
        found: true,
        rows: preview.rows.length,
        added: result.added,
        skippedDuplicates: result.skippedDuplicates,
        strategies: result.strategies,
      },
    };
  }

  private dropExpiredFlows(): void {
    const now = this.now();
    for (const [id, flow] of this.flows) if (flow.expiresAt <= now) this.flows.delete(id);
  }
}
