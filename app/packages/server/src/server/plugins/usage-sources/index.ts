// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { homedir } from "node:os";
import type { UsageReference } from "../../agent/agent-sdk-types.js";
import { join, dirname } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { UsageResetError, type UsageResetProvider } from "../../usage-resets/index.js";
import { createHash } from "node:crypto";
import type { AgentUsageSession, ProviderUsageEnvironment } from "../../agent/agent-sdk-types.js";
import {
  toneFromUsedPct,
  type UsageBalance,
  type UsageScope,
  type UsageWindow,
} from "@getpaseo/plugin/server/usage";
import { z } from "zod";
import type { Logger } from "pino";
import {
  UsageReportSchema,
  UsageReportWireSchema,
  normalizeUsageReportWire,
  type ProviderUsage,
  type UsageReportEntry,
  type UsageProblem,
  type UsageReport,
} from "@getpaseo/protocol/messages";
import { selectProviderUsageEnv } from "./provider-env.js";
import {
  discoverScopedUsageAccount,
  sameScopedAccount,
  usageReferenceScope,
} from "../../../features/providers/usage-account-references/index.js";

export interface UsageSource {
  id: string;
  label: string;
  icon?: string;
  identify?(input: unknown): Promise<{ key: string; label?: string } | null>;
  resets?: UsageResetProvider;
  /** Provider IDs associated with this source, used for default visibility and scoped host discovery. */
  providers?: readonly string[];
  /** "manual" fetches only on an explicit refresh; absent means "automatic". */
  refresh?: "automatic" | "manual";
  discover(scope: UsageScope): Promise<unknown>;
  fetch(input: unknown): Promise<unknown>;
}

interface Login {
  input: unknown;
  harness: string;
  provider?: string;
}

interface KnownReport {
  source: UsageSource;
  logins: [Login, ...Login[]];
  accountKey: string;
  input: unknown;
  sessionReference?: boolean;
  /** Amble: a saved sign-in resolved through the source's session discovery. */
  referenceScope?: Extract<UsageScope, { kind: "session" }>;
  label?: string;
}

export interface AgentUsageLookup {
  hasAgent(id: string): boolean;
  usageSession(id: string): AgentUsageSession | null;
  /** Enabled providers configured with usage-locator env vars for scoped host discovery. */
  providerEnvironments?(): ProviderUsageEnvironment[];
  resolveLaunch?(
    provider: string,
  ): Promise<import("@getpaseo/plugin/server/provider").ProviderLaunch | undefined>;
  /** Whether the provider (or a custom provider derived from it) is installed and enabled. */
  isProviderActive?(provider: string, options?: { forceRefresh?: boolean }): Promise<boolean>;
}

interface DiscoverOptions {
  forceRefresh?: boolean;
  scope: UsageScope;
  /** When set, dispatch ONLY to usage sources whose declared `providers` includes this ID. */
  matchProvider?: string;
  /** Names logins discovered in this scope; defaults to the account's harness or source label. */
  harness?: string;
  /** This scope's last result; a source whose discovery fails keeps its accounts from it. */
  previous?: ReadonlyMap<string, KnownReport>;
}

interface PresentReportOptions {
  entry: UsageReportEntry;
  known: KnownReport;
}

interface MergeReportsOptions {
  into: Map<string, KnownReport>;
  reports: Iterable<[string, KnownReport]>;
}

/** Usage an agent's provider saw while working, in a usage source's canonical shapes. */
export interface UsageObservation {
  sourceId: string;
  windows: UsageWindow[];
  balances?: UsageBalance[];
  planLabel?: string;
}

// A failed fetch is retried sooner than a successful one is refreshed, doubling up to the TTL.
// A failure with `retryAt` is not retried before then.
const ERROR_RETRY_MS = 30_000;
// A cached-only read waits this long for an account still being placed, then answers without it.
const CACHED_LOOKUP_WAIT_MS = 1_000;
const DISCOVERY_CACHE_MAX = 256;

export interface ListUsageReportsOptions {
  forceRefresh?: boolean;
  reportIds?: string[];
  agentId?: string;
  onReport?: (report: UsageReportEntry) => void;
}

const RATE_LIMIT_MIN_WAIT_MS = 5 * 60_000;
// A vendor's "try again in N hours" is believed up to a day; a bad value must not mute an account
// until the host restarts.
const RATE_LIMIT_MAX_WAIT_MS = 24 * 3_600_000;
const RATE_LIMIT_UNITS_MS: Record<string, number> = { s: 1_000, m: 60_000, h: 3_600_000 };

/** How long a rate-limited account must be left alone; undefined when it was not limited. */
export function rateLimitWaitMs(report: UsageReportEntry["report"]): number | undefined {
  if (report.status === "unavailable")
    return report.problem.kind === "rejected" && report.problem.status === 429
      ? RATE_LIMIT_MIN_WAIT_MS
      : undefined;
  if (report.status !== "error" || !/rate.?limit|\b429\b|too many requests/i.test(report.error))
    return undefined;
  const retry = /try again in (\d+)\s*([smh])/i.exec(report.error);
  const asked = retry ? Number(retry[1]) * RATE_LIMIT_UNITS_MS[retry[2]!.toLowerCase()]! : 0;
  return Math.min(RATE_LIMIT_MAX_WAIT_MS, Math.max(RATE_LIMIT_MIN_WAIT_MS, asked));
}

interface CachedUsage {
  at: number;
  entry: UsageReportEntry;
  /** A rate-limited account is not asked again before this, even by a forced refresh. */
  retryAt?: number;
}

/**
 * Groups discovered logins by account and caches their usage for five minutes (failures for
 * less, or until the `retryAt` the source gave). Usage an agent observes while working is merged
 * into the cached report of its account and announced to subscribers; it never fetches. A manual
 * source is fetched only by `forceRefresh`, and its result answers every other request until the
 * next one.
 */
export class UsageSourceRegistry {
  private readonly sources = new Map<string, UsageSource>();
  private readonly known = new Map<string, KnownReport>();
  private readonly sessionReferences = new Map<string, KnownReport>();
  private pendingDiscovery: { forced: boolean; request: Promise<string[]> } | null = null;
  private discoveryGeneration = 0;
  // Accounts a source reported for a scope, kept briefly so repeated reads do not spawn it again.
  private readonly discoveryCache = new Map<string, { expiresAtMs: number; accounts: unknown }>();
  private readonly discoveryInFlight = new Map<
    string,
    { forced: boolean; promise: Promise<unknown> }
  >();
  private sourceRevision = 0;
  private defaults = new Map<string, KnownReport>();
  private defaultsByScope = new Map<string, Map<string, KnownReport>>();
  private readonly byAgent = new Map<string, Map<string, KnownReport>>();
  private readonly cache = new Map<string, CachedUsage>();
  private readonly successful = new Map<string, NonNullable<UsageReportEntry["lastSuccessful"]>>();
  private readonly pending = new Map<string, Promise<UsageReportEntry>>();
  private readonly failures = new Map<string, number>();
  private readonly listeners = new Set<(entry: UsageReportEntry) => void>();
  // Agents whose account was resolved only to place an observation. Kept apart from `byAgent`,
  // which also decides the host list, so working does not add an agent's account to it.
  private readonly observedAgents = new Map<
    string,
    { sessionKey: string; reports: Promise<Map<string, KnownReport>> }
  >();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly ttlMs = 300_000,
    private readonly logger: Pick<Logger, "warn"> = { warn: console.warn },
    private readonly agents: AgentUsageLookup = { hasAgent: () => false, usageSession: () => null },
    private readonly deadlineMs = 20_000,
    /** A forced refresh this soon after a good report is answered by that report. */
    private readonly forcedMinIntervalMs = 0,
    /** How long discovered accounts are reused; 0 probes the source every time. */
    private readonly discoveryTtlMs = 0,
  ) {}

  /** Forget discovered accounts, for one source or all, so the next read probes again. */
  invalidateDiscovery(sourceId?: string): void {
    if (sourceId === undefined) {
      this.discoveryCache.clear();
      this.discoveryInFlight.clear();
      return;
    }
    const prefix = `${sourceId}\0`;
    deletePrefixed(this.discoveryCache, prefix);
    deletePrefixed(this.discoveryInFlight, prefix);
  }

  register(source: UsageSource): void {
    if (this.sources.has(source.id)) throw new Error(`Duplicate usage source: ${source.id}`);
    this.sources.set(source.id, source);
    this.sourceRevision++;
    this.pendingDiscovery = null;
  }

  unregister(id: string): void {
    const prefix = `${id}:`;
    this.sources.delete(id);
    this.invalidateDiscovery(id);
    this.sourceRevision++;
    this.pendingDiscovery = null;
    deletePrefixed(this.sessionReferences, prefix);
    deletePrefixed(this.defaults, prefix);
    for (const reports of this.defaultsByScope.values()) deletePrefixed(reports, prefix);
    for (const reports of this.byAgent.values()) deletePrefixed(reports, prefix);
    deletePrefixed(this.known, prefix);
    deletePrefixed(this.cache, prefix);
    deletePrefixed(this.successful, prefix);
    deletePrefixed(this.pending, prefix);
    deletePrefixed(this.failures, prefix);
    this.observedAgents.clear();
  }

  /** Called with each report the registry updates on its own, outside any list request. */
  subscribe(listener: (entry: UsageReportEntry) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Merges usage an agent observed into the cached reports of the account it runs under, and
   * announces each one changed. Windows the observation does not name (per-model weekly limits)
   * keep their fetched values, and the cache keeps its fetch time, so the next refresh still
   * fetches them. An observation carries data only: it never fetches, so an agent's work never
   * spends the vendor's rate limit. With no successful report to merge into, it changes nothing.
   * With no app listening, only reports a client already listed take the observation.
   */
  async observeUsage(agentId: string, observation: UsageObservation): Promise<void> {
    const reports =
      this.listeners.size > 0
        ? await this.observedReports(agentId)
        : (this.byAgent.get(agentId) ?? new Map<string, KnownReport>());
    for (const [id, report] of reports) {
      if (
        report.source.id === observation.sourceId &&
        this.sources.get(report.source.id) === report.source
      )
        this.mergeObservation(id, observation);
    }
  }

  /**
   * The windows last reported for the account an agent runs under, from what the registry
   * already holds. Read-only: it never discovers or fetches, so asking costs no vendor request.
   * An account still being placed is waited for briefly, never past `CACHED_LOOKUP_WAIT_MS`.
   */
  async cachedAgentWindows(agentId: string): Promise<UsageWindow[]> {
    const reports =
      this.byAgent.get(agentId) ??
      (await withinMs(this.observedAgents.get(agentId)?.reports, CACHED_LOOKUP_WAIT_MS)) ??
      new Map<string, KnownReport>();
    const windows: UsageWindow[] = [];
    for (const [id, known] of reports) {
      const report = this.successful.get(cacheIdentity(id, known))?.report;
      if (report?.status === "available") windows.push(...report.windows);
    }
    return windows;
  }

  private async observedReports(agentId: string): Promise<Map<string, KnownReport>> {
    const listed = this.byAgent.get(agentId);
    if (listed) return listed;
    const session = this.agents.usageSession(agentId);
    if (!session) {
      this.observedAgents.delete(agentId);
      return new Map();
    }
    const observed = this.observedAgents.get(agentId);
    if (observed?.sessionKey === session.sessionKey) return observed.reports;
    const reports = this.discover({
      scope: {
        kind: "session",
        provider: session.provider,
        model: session.model,
        env: session.env,
        launch: session.launch,
      },
    });
    this.observedAgents.set(agentId, { sessionKey: session.sessionKey, reports });
    return reports;
  }

  private mergeObservation(id: string, observation: UsageObservation): void {
    for (const [cacheKey, cached] of this.cache) {
      const { entry } = cached;
      if (entry.id !== id || entry.report.status !== "available") continue;
      const report = mergeObservedReport(entry.report, observation);
      if (!report) continue;
      const at = new Date(this.now()).toISOString();
      const next: UsageReportEntry = { ...entry, fetchedAt: at, successfulAt: at, report };
      this.cache.set(cacheKey, { ...cached, entry: next });
      this.successful.set(cacheKey, { fetchedAt: at, report });
      this.announce(next);
    }
  }

  private announce(entry: UsageReportEntry): void {
    for (const listener of this.listeners) {
      try {
        listener(entry);
      } catch (error) {
        this.logger.warn({ err: error }, "Usage report listener failed");
      }
    }
  }

  async resolveReference(reference: UsageReference): Promise<string | null> {
    const source = this.sources.get(reference.source);
    if (!source) return null;
    return this.identify(source, reference.input);
  }

  private async identify(source: UsageSource, input: unknown): Promise<string | null> {
    await this.discoverReportIds();
    if (this.sources.get(source.id) !== source) return null;
    for (const [id, known] of this.known) {
      if (
        known.source === source &&
        known.logins.some(
          ({ input: candidate }) =>
            isDeepStrictEqual(candidate, input) || legacyInputMatches(source.id, input, candidate),
        )
      )
        return id;
    }
    const referenceScope = source.identify ? null : usageReferenceScope(source.id, input);
    if (referenceScope) return this.identifyScope(source, referenceScope);
    if (!source.identify) return null;
    const account = await source.identify(input);
    if (this.sources.get(source.id) !== source) return null;
    if (!account || !/^[A-Za-z0-9._-]{1,128}$/.test(account.key)) return null;
    const id = `${source.id}:${account.key}`;
    this.sessionReferences.set(id, {
      source,
      logins: [{ input, harness: source.label }],
      input,
      accountKey: account.key,
      label: account.label,
      sessionReference: true,
    });
    this.mergeKnown();
    return id;
  }

  private async identifyScope(
    source: UsageSource,
    referenceScope: Extract<UsageScope, { kind: "session" }>,
  ): Promise<string | null> {
    let account: Awaited<ReturnType<typeof discoverScopedUsageAccount>>;
    try {
      account = await discoverScopedUsageAccount(source, referenceScope);
    } catch (error) {
      this.logger.warn({ sourceId: source.id, err: error }, "Usage reference discovery failed");
      return null;
    }
    if (!account || this.sources.get(source.id) !== source) return null;
    const id = `${source.id}:${account.key}`;
    this.sessionReferences.set(id, {
      source,
      logins: [
        {
          input: account.input,
          harness: account.harness ?? source.label,
          ...(account.provider ? { provider: account.provider } : {}),
        },
      ],
      input: account.input,
      accountKey: account.key,
      label: account.label,
      sessionReference: true,
      referenceScope,
    });
    this.mergeKnown();
    return id;
  }

  async listReports(options: ListUsageReportsOptions = {}): Promise<UsageReportEntry[]> {
    if (options.agentId !== undefined && options.reportIds !== undefined)
      throw new Error("agentId and reportIds cannot be combined");
    this.pruneAgents();
    let ids: string[];
    let reports = this.known;
    if (options.agentId !== undefined) {
      if (!this.agents.hasAgent(options.agentId))
        throw new Error(`Unknown agent: ${options.agentId}`);
      reports = await this.discoverAgent(options.agentId, options.forceRefresh === true);
      this.mergeKnown();
      ids = [...reports.keys()];
    } else if (options.reportIds !== undefined) {
      ids = options.reportIds;
    } else {
      ids = await this.discoverReportIds(options.forceRefresh === true);
    }
    const uniqueIds = [...new Set(ids)];
    const checkProvider =
      options.agentId === undefined
        ? this.createProviderActivityChecker(options.forceRefresh)
        : undefined;
    return Promise.all(
      uniqueIds.flatMap((id) => {
        const known = reports.get(id);
        if (!known) return [];
        const saved = options.forceRefresh ? undefined : this.expiredEntry(id, known);
        // Resolve each report's provider hint alongside its fetch so a slow provider probe
        // never blocks unrelated reports from fetching or streaming.
        const fetched = this.fetchId(id, known, options.forceRefresh);
        const defaultEnabled = this.resolveDefaultEnabled(known, checkProvider);
        const stamp = (entry: UsageReportEntry, enabled: boolean | undefined) => {
          const presented = presentReport({ entry, known });
          return enabled === false ? { ...presented, defaultEnabled: false } : presented;
        };
        if (saved && !options.onReport) {
          // Answer with the expired report; the fetch fills the cache for the next read.
          fetched.catch((error: unknown) =>
            this.logger.warn({ sourceId: known.source.id, err: error }, "Usage fetch failed"),
          );
          return [defaultEnabled.then((enabled) => stamp(saved, enabled))];
        }
        let settled = false;
        if (saved) {
          void defaultEnabled.then((enabled) => {
            if (!settled) options.onReport?.(stamp(saved, enabled));
            return undefined;
          });
        }
        return [
          Promise.all([fetched, defaultEnabled]).then(([entry, enabled]) => {
            settled = true;
            const stamped = stamp(entry, enabled);
            options.onReport?.(stamped);
            return stamped;
          }),
        ];
      }),
    );
  }

  private discoverReportIds(forceRefresh = false): Promise<string[]> {
    const pending = this.pendingDiscovery;
    if (pending && (!forceRefresh || pending.forced)) return pending.request;
    const revision = this.sourceRevision;
    const generation = ++this.discoveryGeneration;
    const request: Promise<string[]> = (async () => {
      const defaultsByScope = await this.discoverHost(forceRefresh);
      if (revision !== this.sourceRevision) return [];
      // A forced discovery started after this one; its answer replaces this older one.
      if (generation !== this.discoveryGeneration) {
        return this.pendingDiscovery?.request ?? [...this.known.keys()];
      }
      this.defaultsByScope = defaultsByScope;
      const defaults = new Map<string, KnownReport>();
      for (const scoped of defaultsByScope.values()) {
        mergeReports({ into: defaults, reports: scoped });
      }
      for (const [id, known] of this.sessionReferences) {
        try {
          const current = known.referenceScope
            ? sameScopedAccount(
                known,
                await discoverScopedUsageAccount(known.source, known.referenceScope),
              )
            : (await known.source.identify?.(known.input))?.key === known.accountKey;
          if (this.sessionReferences.get(id) !== known) continue;
          if (this.sources.get(known.source.id) !== known.source || !current)
            this.sessionReferences.delete(id);
        } catch {
          if (this.sessionReferences.get(id) === known) this.sessionReferences.delete(id);
          this.logger.warn({ sourceId: known.source.id }, "Usage session identity failed");
        }
      }
      if (revision !== this.sourceRevision) return [];
      this.defaults = defaults;
      this.reconcileAgentReports(defaults);
      this.mergeKnown();
      return [...this.known.keys()];
    })();
    this.pendingDiscovery = { forced: forceRefresh, request };
    const clear = () => {
      if (this.pendingDiscovery?.request === request) this.pendingDiscovery = null;
    };
    void request.then(clear, clear);
    return request;
  }

  private reconcileAgentReports(defaults: Map<string, KnownReport>): void {
    for (const [agentId, agentReports] of this.byAgent) {
      const reports = new Map<string, KnownReport>();
      for (const report of agentReports.values()) {
        for (const login of report.logins) {
          // A recovered profile can replace a temporary locator identity. The same
          // credential locator establishes continuity; labels and quota values do not.
          const matches = [...defaults.values()].filter(
            (current) =>
              current.source === report.source &&
              current.logins.some(({ input }) => isDeepStrictEqual(login.input, input)),
          );
          const current = matches.length === 1 ? matches[0]! : report;
          const id = `${current.source.id}:${current.accountKey}`;
          const known = reports.get(id);
          if (!known) {
            // Keep only this agent's login. Another harness's working login must
            // never replace the agent's failure or broaden its account scope.
            reports.set(id, { ...current, input: login.input, logins: [login] });
            continue;
          }
          if (!known.logins.some((existing) => sameLogin(existing, login)))
            known.logins.push(login);
        }
      }
      this.byAgent.set(agentId, reports);
    }
  }

  private configuredProviderScopes(): DiscoverOptions[] {
    const scopes: DiscoverOptions[] = [];
    for (const {
      provider,
      label,
      env,
      configuredEnvKeys,
      launch,
    } of this.agents.providerEnvironments?.() ?? []) {
      const sanitizedEnv = selectProviderUsageEnv({ provider, env, configuredEnvKeys, launch });
      if (!sanitizedEnv) continue;
      scopes.push({
        scope: { kind: "session", provider, env: sanitizedEnv },
        matchProvider: provider,
        harness: label,
      });
    }
    return scopes;
  }

  private async discoverHost(
    forceRefresh: boolean,
  ): Promise<Map<string, Map<string, KnownReport>>> {
    // A configured provider's own locator env can name a login the daemon's default env doesn't,
    // so discover it before any of its agents run. The host's global logins come first in each
    // account's fallback order. Configured-provider scopes are dispatched ONLY to sources whose
    // declared `providers` includes that provider's base ID and carry ONLY allowlisted locator vars.
    const scopes: DiscoverOptions[] = [
      { scope: { kind: "global" } },
      ...this.configuredProviderScopes(),
    ];
    // Each launch environment is discovered once, under the first provider that uses it,
    // and keeps its own last result across transient discovery failures.
    const unique = new Map<string, DiscoverOptions>();
    for (const entry of scopes) {
      const key = canonicalJson(entry.scope);
      if (!unique.has(key)) unique.set(key, entry);
    }
    const previous = this.defaultsByScope;
    const settled = await Promise.all(
      [...unique].map(
        async ([key, entry]) =>
          [
            key,
            await this.discover({ ...entry, forceRefresh, previous: previous.get(key) }),
          ] as const,
      ),
    );
    return new Map(settled);
  }

  private hintedProviders(known: KnownReport): string[] {
    const fromLogins = [
      ...new Set(known.logins.flatMap((login) => (login.provider ? [login.provider] : []))),
    ];
    if (fromLogins.length > 0) return fromLogins;
    return known.source.providers ? [...new Set(known.source.providers)] : [];
  }

  private createProviderActivityChecker(
    forceRefresh?: boolean,
  ): ((provider: string) => Promise<boolean>) | undefined {
    const isProviderActive = this.agents.isProviderActive;
    if (!isProviderActive) return undefined;
    const checks = new Map<string, Promise<boolean>>();
    return (provider: string) => {
      const existing = checks.get(provider);
      if (existing) return existing;
      const check = isProviderActive(provider, { forceRefresh }).catch((error) => {
        this.logger.warn({ provider, err: error }, "Usage provider availability hint failed");
        return true;
      });
      checks.set(provider, check);
      return check;
    };
  }

  private async resolveDefaultEnabled(
    known: KnownReport,
    checkProvider: ((provider: string) => Promise<boolean>) | undefined,
  ): Promise<boolean | undefined> {
    if (!checkProvider) return undefined;
    const hinted = this.hintedProviders(known);
    if (hinted.length === 0) return undefined;
    return (await anyTrue(hinted.map(checkProvider))) ? undefined : false;
  }

  private pruneAgents(): void {
    for (const id of this.byAgent.keys()) {
      if (!this.agents.hasAgent(id)) this.byAgent.delete(id);
    }
    for (const id of this.observedAgents.keys()) {
      if (!this.agents.hasAgent(id)) this.observedAgents.delete(id);
    }
    this.mergeKnown();
  }

  private async discoverAgent(
    agentId: string,
    forceRefresh = false,
  ): Promise<Map<string, KnownReport>> {
    const session = this.agents.usageSession(agentId);
    if (!session) {
      this.byAgent.delete(agentId);
      return new Map();
    }
    const previous = this.byAgent.get(agentId);
    const revision = this.sourceRevision;
    const reports = await this.discover({
      forceRefresh,
      scope: {
        kind: "session",
        provider: session.provider,
        model: session.model,
        env: session.env,
        launch: session.launch,
      },
    });
    const current = this.agents.usageSession(agentId);
    if (
      revision !== this.sourceRevision ||
      !this.agents.hasAgent(agentId) ||
      current?.sessionKey !== session.sessionKey ||
      current.provider !== session.provider ||
      current.model !== session.model
    ) {
      if (this.byAgent.get(agentId) === previous) this.byAgent.delete(agentId);
      return new Map();
    }

    this.byAgent.set(agentId, reports);
    return reports;
  }

  private mergeKnown(): void {
    const previous = new Map(this.known);
    this.known.clear();
    for (const reports of [this.defaults, this.sessionReferences, ...this.byAgent.values()]) {
      mergeReports({
        into: this.known,
        reports: [...reports].filter(
          ([, report]) => this.sources.get(report.source.id) === report.source,
        ),
      });
    }
    // Preserve reset authority while discovery returns the same account and locators.
    for (const [id, next] of this.known) {
      const retained = previous.get(id);
      if (
        retained?.source === next.source &&
        retained.accountKey === next.accountKey &&
        retained.label === next.label &&
        isDeepStrictEqual(retained.logins, next.logins)
      )
        this.known.set(id, retained);
    }
    // Fetch freshness expires independently of successful snapshots. Retain only live identities.
    const active = this.activeCacheKeys();
    for (const key of this.successful.keys()) if (!active.has(key)) this.successful.delete(key);
    for (const key of this.cache.keys()) if (!active.has(key)) this.cache.delete(key);
    for (const key of this.failures.keys()) if (!active.has(key)) this.failures.delete(key);
  }

  private activeCacheKeys(): Set<string> {
    return new Set(
      [this.known, this.defaults, ...this.byAgent.values()].flatMap((reports) =>
        [...reports].map(([id, report]) => resultKey(id, report)),
      ),
    );
  }

  private async discover({
    scope,
    matchProvider,
    harness,
    previous = new Map(),
    forceRefresh = false,
  }: DiscoverOptions): Promise<Map<string, KnownReport>> {
    const targets = matchProvider
      ? [...this.sources.values()].filter((source) => source.providers?.includes(matchProvider))
      : [...this.sources.values()];
    const discovered = await Promise.all(
      targets.map(async (source) => {
        const reports = new Map<string, KnownReport>();
        try {
          const sourceAccounts = await this.cachedSourceAccounts(source, scope, forceRefresh);
          if (this.sources.get(source.id) !== source) return reports;
          const accounts = z
            .array(
              z.object({
                key: z.string().regex(/^[A-Za-z0-9._-]{1,128}$/),
                label: z.string().optional(),
                harness: z.string().min(1).optional(),
                provider: z.string().min(1).optional(),
                input: z.json(),
              }),
            )
            .parse(sourceAccounts);
          for (const account of accounts) {
            const id = `${source.id}:${account.key}`;
            const known = reports.get(id);
            // COMPAT(usageLoginHarness): added in v0.11.0, remove after 2027-04-05 once plugin floor >= v0.11.0.
            const login: Login = {
              input: account.input,
              harness: harness ?? account.harness ?? source.label,
              ...(account.provider ? { provider: account.provider } : {}),
            };
            if (known) {
              if (!known.logins.some((existing) => sameLogin(existing, login)))
                known.logins.push(login);
            } else
              reports.set(id, {
                source,
                logins: [login],
                label: account.label,
                input: account.input,
                accountKey: account.key,
              });
          }
        } catch (error) {
          this.logger.warn({ sourceId: source.id, err: error }, "Usage source discovery failed");
          // A failed store read does not confirm removal. Agent session discovery has no previous
          // mapping because a resumed agent may use a different launch environment.
          for (const [id, report] of previous) {
            if (report.source === source) reports.set(id, report);
          }
        }
        return reports;
      }),
    );
    const merged = new Map<string, KnownReport>();
    for (const reports of discovered) {
      for (const [id, report] of reports) merged.set(id, report);
    }
    return merged;
  }

  private cachedSourceAccounts(
    source: UsageSource,
    scope: UsageScope,
    forceRefresh: boolean,
  ): Promise<unknown> {
    const key = `${source.id}\0${canonicalJson(scope)}`;
    const cached = this.discoveryCache.get(key);
    if (!forceRefresh && cached && this.now() < cached.expiresAtMs)
      return Promise.resolve(cached.accounts);
    const running = this.discoveryInFlight.get(key);
    if (running && (!forceRefresh || running.forced)) return running.promise;

    const promise: Promise<unknown> = this.discoverSourceAccounts(source, scope)
      .then((accounts) => {
        // Only the newest probe for this key may fill the cache.
        if (this.discoveryInFlight.get(key)?.promise !== promise || this.discoveryTtlMs <= 0)
          return accounts;
        if (!this.discoveryCache.has(key) && this.discoveryCache.size >= DISCOVERY_CACHE_MAX) {
          const oldest = this.discoveryCache.keys().next().value;
          if (oldest !== undefined) this.discoveryCache.delete(oldest);
        }
        this.discoveryCache.set(key, { expiresAtMs: this.now() + this.discoveryTtlMs, accounts });
        return accounts;
      })
      .finally(() => {
        if (this.discoveryInFlight.get(key)?.promise === promise)
          this.discoveryInFlight.delete(key);
      });
    this.discoveryInFlight.set(key, { forced: forceRefresh, promise });
    return promise;
  }

  private async discoverSourceAccounts(source: UsageSource, scope: UsageScope): Promise<unknown> {
    const inputs = await source.discover(scope);
    if (this.sources.get(source.id) !== source) return [];
    // COMPAT(usageIdentity): added in v0.10.0, remove after 2027-04-02.
    if (
      source.identify &&
      Array.isArray(inputs) &&
      !inputs.every(
        (entry) => entry && typeof entry === "object" && "key" in entry && "input" in entry,
      )
    ) {
      const accounts = await Promise.all(
        inputs.map(async (input) => {
          const account = await source.identify!(input);
          return account ? { ...account, input } : null;
        }),
      );
      return accounts.filter((account) => account !== null);
    }
    return inputs;
  }

  private async resetTarget(id: string) {
    const known = this.known.get(id);
    if (!known?.source.resets || this.sources.get(known.source.id) !== known.source)
      throw new UsageResetError("usage_reset_unavailable", "unsupported");
    await this.discoverReportIds(true);
    const account = known.source.identify
      ? await known.source.identify(known.input)
      : { key: this.known.get(id)?.accountKey };
    if (
      account?.key !== known.accountKey ||
      this.known.get(id) !== known ||
      this.sources.get(known.source.id) !== known.source
    )
      throw new UsageResetError("usage_reset_unavailable", "account_changed");
    return known;
  }

  private readonly resetReads = new Map<
    string,
    Promise<import("@getpaseo/protocol/usage-resets").UsageResetAvailability>
  >();
  readReset(id: string) {
    const pending = this.resetReads.get(id);
    if (pending) return pending;
    const request = (async () => {
      try {
        const known = await this.resetTarget(id);
        return await known.source.resets!.read(resetInput(known.input), known.accountKey);
      } catch (error) {
        return {
          status: "unavailable" as const,
          reason:
            error instanceof UsageResetError
              ? (error.reason ?? "provider_unavailable")
              : ("provider_unavailable" as const),
        };
      }
    })();
    this.resetReads.set(id, request);
    void request.finally(() => {
      if (this.resetReads.get(id) === request) this.resetReads.delete(id);
    });
    return request;
  }

  async consumeReset(id: string, idempotencyKey: string, authorized: () => boolean) {
    if (!authorized()) throw new UsageResetError("permission_denied");
    const known = await this.resetTarget(id);
    const outcome = await known.source.resets!.consume(
      resetInput(known.input),
      known.accountKey,
      idempotencyKey,
      () =>
        authorized() &&
        this.sources.get(known.source.id) === known.source &&
        this.known.get(id) === known,
    );
    // Drain reads started before redemption; a subsequent forced read must reach the provider.
    await Promise.all([
      ...[...this.pending]
        .filter(([key]) => key.startsWith(`${id}:`))
        .map(([, request]) => request),
      this.resetReads.get(id),
    ]);
    for (const key of this.cache.keys()) if (key.startsWith(`${id}:`)) this.cache.delete(key);
    return outcome;
  }

  // COMPAT(providerUsageList): added in v0.1.98, remove after 2027-03-26.
  async listLegacyUsage(): Promise<{ fetchedAt: string; providers: ProviderUsage[] }> {
    const reports = await this.listReports();
    return {
      fetchedAt: reports.length
        ? reports.reduce(
            (oldest, entry) => (entry.fetchedAt < oldest ? entry.fetchedAt : oldest),
            reports[0]!.fetchedAt,
          )
        : new Date(this.now()).toISOString(),
      providers: reports.flatMap((entry) => {
        // COMPAT(providerUsageList): the legacy list has no status for a report nobody fetched.
        if (entry.report.status === "not_fetched") return [];
        return [
          {
            providerId: entry.sourceId,
            displayName: entry.account.label
              ? `${entry.sourceLabel} (${entry.account.label})`
              : entry.sourceLabel,
            status: entry.report.status,
            planLabel:
              entry.report.status === "available" ? (entry.report.planLabel ?? null) : null,
            windows: entry.report.status === "available" ? entry.report.windows : [],
            balances: entry.report.status === "available" ? (entry.report.balances ?? []) : [],
            details: entry.report.status === "available" ? (entry.report.details ?? []) : [],
            error: legacyError(entry.report, this.now()),
          },
        ];
      }),
    };
  }

  /** The cached report, only once it needs fetching again. */
  private expiredEntry(id: string, known: KnownReport): UsageReportEntry | undefined {
    const cacheKey = cacheIdentity(id, known);
    const cached = this.cache.get(cacheKey);
    return cached && !this.answersWithoutFetch(cacheKey, cached, false) ? cached.entry : undefined;
  }

  private answersWithoutFetch(
    cacheKey: string,
    cached: CachedUsage,
    forceRefresh: boolean,
  ): boolean {
    const now = this.now();
    if (cached.retryAt !== undefined && now < cached.retryAt) return true;
    if (!forceRefresh)
      return (
        now - cached.at <
        this.freshFor(cacheKey, cached.entry, this.sources.get(cached.entry.sourceId))
      );
    // A failure is never held against a forced refresh: the person may just have fixed it.
    return cached.entry.report.status === "available" && now - cached.at < this.forcedMinIntervalMs;
  }

  private fetchId(id: string, known: KnownReport, forceRefresh = false): Promise<UsageReportEntry> {
    const cacheKey = resultKey(id, known);
    const cached = this.cache.get(cacheKey);
    if (cached && this.answersWithoutFetch(cacheKey, cached, forceRefresh))
      return Promise.resolve(cached.entry);
    const pending = this.pending.get(cacheKey);
    if (pending) return pending;
    if (!forceRefresh && known.source.refresh === "manual")
      return Promise.resolve(this.notFetched(id, known));
    const request = (async () => {
      const fetchedAt = new Date(this.now()).toISOString();
      const outcome = await this.fetchWithFallback(known);
      const completedAt = new Date(this.now()).toISOString();
      const entry: UsageReportEntry = {
        id,
        sourceId: known.source.id,
        sourceLabel: known.source.label,
        icon: known.source.icon,
        account: { label: known.label },
        fetchedAt,
        ...outcome,
      };
      if (entry.report.status === "available") {
        entry.successfulAt = completedAt;
      } else {
        entry.lastSuccessful = this.successful.get(cacheKey);
      }
      if (
        this.sources.get(known.source.id) === known.source &&
        this.activeCacheKeys().has(cacheKey)
      ) {
        if (entry.report.status === "available") {
          this.successful.set(cacheKey, {
            fetchedAt: completedAt,
            report: entry.report,
          });
        }
        if (entry.report.status === "error")
          this.failures.set(cacheKey, (this.failures.get(cacheKey) ?? 0) + 1);
        else this.failures.delete(cacheKey);
        this.writeCache(cacheKey, entry, known.source);
      }
      return entry;
    })();
    this.pending.set(cacheKey, request);
    void request.finally(() => {
      if (this.pending.get(cacheKey) === request) this.pending.delete(cacheKey);
    });
    return request;
  }

  /** A manual source's report before the user first refreshes it. */
  private notFetched(id: string, known: KnownReport): UsageReportEntry {
    return {
      id,
      sourceId: known.source.id,
      sourceLabel: known.source.label,
      icon: known.source.icon,
      account: { label: known.label },
      fetchedAt: new Date(this.now()).toISOString(),
      report: { status: "not_fetched" },
    };
  }

  /**
   * How long a cached entry answers: the TTL, or a backoff from 30s after consecutive errors,
   * extended to an error's `retryAt`. With several failed logins, the first one that may succeed
   * decides. A manual source's entry answers until the next explicit refresh.
   */
  private freshFor(cacheKey: string, entry: UsageReportEntry, source?: UsageSource): number {
    if (source?.refresh === "manual") return Number.POSITIVE_INFINITY;
    if (entry.report.status !== "error") return this.ttlMs;
    const failures = Math.max(1, this.failures.get(cacheKey) ?? 1);
    const backoff = Math.min(this.ttlMs, ERROR_RETRY_MS * 2 ** (failures - 1));
    const now = this.now();
    const reports = entry.loginErrors?.map((login) => login.report) ?? [entry.report];
    return Math.min(
      ...reports.map((report) => {
        if (report.status !== "error") return this.ttlMs;
        const retryAt = report.retryAt === undefined ? Number.NaN : Date.parse(report.retryAt);
        return Number.isNaN(retryAt) ? backoff : Math.max(backoff, retryAt - now);
      }),
    );
  }

  // Expired entries stay until their account goes: they answer while the next fetch runs.
  private writeCache(id: string, entry: UsageReportEntry, _source?: UsageSource): void {
    const at = this.now();
    // A source that gives an absolute `retryAt` owns the deadline; deriving a fresh
    // relative wait from the same stale message would push it forward on every retry.
    const declared =
      entry.report.status === "error" && entry.report.retryAt !== undefined
        ? Date.parse(entry.report.retryAt)
        : Number.NaN;
    const wait = Number.isNaN(declared)
      ? rateLimitWaitMs(entry.report)
      : Math.max(0, declared - at);
    this.cache.set(id, { at, entry, ...(wait === undefined ? {} : { retryAt: at + wait }) });
  }

  private async fetchBeforeDeadline(source: UsageSource, input: unknown): Promise<UsageReport> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<UsageReport>((resolve) => {
      timer = setTimeout(
        () => resolve({ status: "error", error: "Usage fetch timed out" }),
        this.deadlineMs,
      );
    });
    try {
      return await Promise.race([this.fetchLogin(source, input), deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async fetchWithFallback(
    known: KnownReport,
  ): Promise<Pick<UsageReportEntry, "report" | "loginErrors">> {
    // Start each login within the same deadline window, then prefer discovery order.
    // Sequential deadlines can exceed the client's RPC timeout before all errors arrive.
    const attempts = known.logins.map((login) =>
      this.fetchBeforeDeadline(known.source, login.input),
    );
    const loginErrors: NonNullable<UsageReportEntry["loginErrors"]> = [];
    for (const [index, login] of known.logins.entries()) {
      const report = await attempts[index]!;
      if (report.status === "available") return { report };
      loginErrors.push({ harness: login.harness, report });
    }
    // COMPAT(usageLoginErrors): added in v0.11.0, remove after 2027-04-05 once app floor >= v0.11.0.
    // Keep the final single report so older apps still parse and display failed accounts.
    return { report: loginErrors[loginErrors.length - 1]!.report, loginErrors };
  }

  private async fetchLogin(source: UsageSource, input: unknown): Promise<UsageReport> {
    try {
      const raw = await source.fetch(input);
      const report = UsageReportSchema.safeParse(raw);
      return report.success
        ? report.data
        : normalizeUsageReportWire(UsageReportWireSchema.parse(raw));
    } catch (error) {
      this.logger.warn({ sourceId: source.id, err: error }, "Usage fetch failed");
      return { status: "error", error: error instanceof Error ? error.message : String(error) };
    }
  }
}

// The legacy RPC has only an error string; the current app owns its own presentation.
// COMPAT(providerUsageList): added in v0.1.98, remove after 2027-03-26.
function legacyProblem(problem: UsageProblem, now: number): string {
  if (problem.kind === "no_quota") return problem.detail;
  const remedy = problem.refreshedBy
    ? `Run ${problem.refreshedBy} to refresh it.`
    : "Sign in again.";
  if (problem.kind === "rejected") return `Login rejected (HTTP ${problem.status}). ${remedy}`;
  const elapsed = Math.max(0, now - Date.parse(problem.expiresAt));
  let ago = "just now";
  if (elapsed >= 86_400_000) ago = `${Math.floor(elapsed / 86_400_000)}d ago`;
  else if (elapsed >= 3_600_000) ago = `${Math.floor(elapsed / 3_600_000)}h ago`;
  else if (elapsed >= 60_000) ago = `${Math.floor(elapsed / 60_000)}m ago`;
  return `Login expired ${ago}. ${remedy}`;
}

// COMPAT(providerUsageList): added in v0.1.98, remove after 2027-03-26.
function legacyError(report: UsageReport, now: number): string | null {
  if (report.status === "error") return report.error;
  if (report.status === "unavailable") return legacyProblem(report.problem, now);
  return null;
}

// An account found in several scopes is one report; its logins keep discovery order, once each.
function mergeReports({ into, reports }: MergeReportsOptions): void {
  for (const [id, report] of reports) {
    const known = into.get(id);
    if (!known) {
      into.set(id, { ...report, logins: [...report.logins] });
      continue;
    }
    if (!known.label && report.label) known.label = report.label;
    for (const login of report.logins) {
      const existing = known.logins.find((candidate) => sameLogin(candidate, login));
      if (!existing) {
        known.logins.push(login);
      } else if (!existing.provider && login.provider) {
        existing.provider = login.provider;
      }
    }
  }
}

function deletePrefixed(map: Map<string, unknown>, prefix: string): void {
  for (const key of map.keys()) {
    if (key.startsWith(prefix)) map.delete(key);
  }
}

/** The report with observed windows/balances/plan merged, or null when nothing matched. */
function mergeObservedReport(
  report: Extract<UsageReport, { status: "available" }>,
  observation: UsageObservation,
): Extract<UsageReport, { status: "available" }> | null {
  let matched = false;
  const windows = report.windows.map((window) => {
    const update = observation.windows.find((candidate) => candidate.id === window.id);
    if (!update || update.usedPct == null) return window;
    matched = true;
    const { runsOutAt: _runsOutAt, shortfallPct: _shortfallPct, ...rest } = window;
    return {
      ...rest,
      usedPct: update.usedPct,
      remainingPct: update.remainingPct ?? Math.max(0, 100 - update.usedPct),
      resetsAt: update.resetsAt ?? window.resetsAt ?? null,
      tone: update.tone ?? toneFromUsedPct(update.usedPct),
    };
  });
  let balances = report.balances;
  if (observation.balances?.length) {
    const next = [...(report.balances ?? [])];
    for (const update of observation.balances) {
      const idx = next.findIndex((existing) => existing.id === update.id);
      if (idx >= 0) next[idx] = update;
      else next.push(update);
      matched = true;
    }
    balances = next;
  }
  const planLabel = observation.planLabel ?? report.planLabel;
  if (!matched && (observation.planLabel === undefined || planLabel === report.planLabel)) {
    return null;
  }
  // The observation is newer than the fetch the report came from.
  const { observedAt: _observedAt, ...rest } = report;
  return {
    ...rest,
    ...(planLabel !== undefined ? { planLabel } : {}),
    windows,
    ...(balances !== undefined ? { balances } : {}),
  };
}

function resetInput(input: unknown): unknown {
  const route = (input as { route?: { store?: string; path?: string } } | null)?.route;
  return route?.store === "codex" && route.path ? { codexHome: dirname(route.path) } : input;
}

function legacyInputMatches(source: string, input: unknown, candidate: unknown): boolean {
  const legacy = input as {
    codexHome?: string;
    claudeConfigDir?: string;
    configDir?: string;
  } | null;
  const route = (candidate as { route?: { store?: string; path?: string } } | null)?.route;
  if (source === "claude" && matchesLegacyKeychain(input, route)) return true;
  if (!route?.path) return false;
  if (source === "codex" && legacy?.codexHome)
    return route.store === "codex" && route.path === join(legacy.codexHome, "auth.json");
  if (source === "claude" && (legacy?.claudeConfigDir || legacy?.configDir))
    return (
      route.store === "claude" &&
      dirname(route.path) === (legacy.claudeConfigDir || legacy.configDir)
    );
  return false;
}

function matchesLegacyKeychain(input: unknown, route: { store?: string } | undefined): boolean {
  const legacy = input as { configDir?: string; claudeConfigDir?: string } | null;
  return (
    route?.store === "keychain" &&
    (legacy?.configDir || legacy?.claudeConfigDir) === join(homedir(), ".claude")
  );
}

// Inputs are opaque JSON locators. Canonical equality deduplicates discovery across scopes.
// The harness only names a login, so the scope that finds it first decides what it is called.
function sameLogin(a: Login, b: Login): boolean {
  return canonicalJson(a.input) === canonicalJson(b.input);
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, nested) =>
    nested !== null && typeof nested === "object" && !Array.isArray(nested)
      ? Object.fromEntries(Object.entries(nested).sort(([a], [b]) => a.localeCompare(b)))
      : nested,
  );
}

// Account identity groups cards; the ordered login set identifies a fetch result. A manual
// result belongs to the account: the user refreshed that card, and agents that join or leave the
// account change its logins without making the result stale.
function resultKey(id: string, known: KnownReport): string {
  if (known.source.refresh === "manual") return id;
  return cacheIdentity(id, known);
}

function cacheIdentity(id: string, known: KnownReport): string {
  return `${id}:${createHash("sha256")
    .update(canonicalJson(known.logins.map((login) => login.input)))
    .digest("hex")}`;
}

// Labels describe the current discovery, while cached polls and history belong to login inputs.
function presentReport({ entry, known }: PresentReportOptions): UsageReportEntry {
  return {
    ...entry,
    sourceLabel: known.source.label,
    icon: known.source.icon,
    account: { label: known.label },
    ...(known.source.refresh === "manual" ? { refresh: "manual" as const } : {}),
    ...(entry.loginErrors
      ? {
          // Errors are emitted only when every ordered login failed, so positions match inputs.
          loginErrors: entry.loginErrors.map((error, index) => ({
            ...error,
            harness: known.logins[index]?.harness ?? error.harness,
          })),
        }
      : {}),
  };
}

/** The value, or undefined when it is absent, fails or takes longer than `ms`. */
async function withinMs<T>(value: Promise<T> | undefined, ms: number): Promise<T | undefined> {
  if (!value) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(resolve, ms, undefined);
    timer.unref?.();
  });
  try {
    return await Promise.race([value.catch(() => undefined), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Resolves true as soon as any check resolves true, or false once every check resolves false. */
function anyTrue(checks: readonly Promise<boolean>[]): Promise<boolean> {
  if (checks.length === 0) return Promise.resolve(false);
  return new Promise((resolve) => {
    let remaining = checks.length;
    let settled = false;
    for (const check of checks) {
      void (async () => {
        const value = await check;
        if (settled) return;
        if (value) {
          settled = true;
          resolve(true);
          return;
        }
        remaining -= 1;
        if (remaining === 0) {
          settled = true;
          resolve(false);
        }
      })();
    }
  });
}
