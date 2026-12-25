import {
  AMBLE_ROUTING_PROVIDER_ID,
  ambleRoutingModelId,
  type AmbleRoutingConnectionUsage,
  type AmbleRoutingEntry,
  type AmbleRoutingStrategy,
  type AmbleRoutingHealth,
  type AmbleRoutingListSnapshot,
  type AmbleRoutingUsageEntry,
} from "@amble/protocol/amble-routing";
import {
  eligibleEntries,
  isRoutingSwitchableFailure,
  selectEntry,
  type EntrySelection,
  type SwitchMode,
} from "./engine.js";
import { fallbackCooldownMs } from "./cooldown.js";
import { parseLimitInfo, type LimitInfo } from "./limit-info.js";
import { RoutingListStore, type StoredRoutingList } from "./list-store.js";
import {
  exhaustedNotice,
  formatResetTime,
  returnedToTopNotice,
  strategySwitchNotice,
  switchedNotice,
  type NoticeEntry,
} from "./notices.js";
import type { PolicyEntryVerdict, RoutingConnection, RoutingPolicy } from "./policy.js";
import type { ChatRoutingState } from "./chat-state.js";
import type { RoutingChatStore } from "./chat-store.js";
import type { RoutingStart } from "./creation.js";
import type { ProviderLimitSignal } from "../../../server/agent/agent-sdk-types.js";
import {
  MAX_COOLDOWN_MS,
  modelScopeKey,
  RoutingUsageStore,
  type ConnectionUsageRecord,
} from "./usage-store.js";
import { planPoolRecovery } from "../../../server/agent/providers/account-switching/index.js";

type RoutingBench = Extract<ReturnType<typeof planPoolRecovery>, { action: "rotate" }>["bench"];

/**
 * Whether a failure blames the entry's model and not its connection: "model not found", a plan
 * without the model, or a spent model-family or per-model usage window.
 */
function blamesModelOnly(info: LimitInfo, bench: RoutingBench | undefined): boolean {
  if (info.modelScoped || bench?.reason === "entitlement") return true;
  return bench?.reason === "usage" && bench.scope === "model";
}

/** Marks a failure that blames a monthly limit, whose reset may be weeks ahead. */
function monthlyLimit(failure: { message: string; signal?: ProviderLimitSignal }): {
  monthly?: true;
} {
  const window = failure.signal?.window;
  const monthly = window ? window === "monthly" : /\bmonthly\b/i.test(failure.message);
  return monthly ? { monthly: true } : {};
}

/**
 * Cooldowns the host keeps for some connections (ADR-0341). Connection ids and benches only:
 * routing imports no account module, and the host wires one in.
 */
export interface RoutingAccounts {
  /** Null when the connection is ready, undefined when the host does not hold it. */
  cooling(
    providerId: string,
    model?: string,
  ): { until: number; reason?: string } | null | undefined;
  /** True when the host recorded the bench. */
  recordBench(providerId: string, bench: RoutingBench, model?: string): boolean | void;
}

/**
 * What a cooling entry waits for, from routing's reason or the pool's. Null for anything a reset
 * time does not answer.
 */
function waitingReason(reason: string | undefined): "usage" | "rate" | "authentication" | null {
  if (reason === "usage" || reason === "billing") return "usage";
  if (reason === "rate") return "rate";
  if (reason === "authentication" || reason === "terminal-authentication") return "authentication";
  return reason === "entitlement" ? "authentication" : null;
}

/** The provider-snapshot entry for `amble-routing`; structurally a ProviderSnapshotEntry. */
export interface RoutingProviderEntry {
  provider: typeof AMBLE_ROUTING_PROVIDER_ID;
  status: "ready" | "unavailable";
  enabled: true;
  label: string;
  description: string;
  error?: string;
  models: {
    provider: string;
    id: string;
    label: string;
    description: string;
    isDefault: boolean;
  }[];
  modes: [];
}

/** The host's view of the saved connections. Credentials never cross this interface. */
export interface RoutingConnectionCatalog {
  describe(providerId: string): RoutingConnection | undefined;
}

export interface RoutingLimitedAccount {
  /** The person's label for the entry, else the saved connection's name. */
  name: string;
  reason: "usage" | "rate";
  /** Epoch ms the provider reported; absent when it did not say. */
  resetsAt?: number;
}

export interface RoutingTarget {
  entry: AmbleRoutingEntry;
  index: number;
  connection: RoutingConnection;
}

export type RequestStartPlan =
  | { kind: "stay" }
  | { kind: "switch"; target: RoutingTarget; mode: SwitchMode; notice: string }
  | { kind: "unavailable" };

export type FailoverPlan =
  | { kind: "ignore" }
  | {
      kind: "switch";
      target: RoutingTarget;
      mode: SwitchMode;
      notice: string;
      failed: NoticeEntry | null;
    }
  | { kind: "stop"; notice: string };

export interface FailoverInput {
  chat: ChatRoutingState;
  attempted: Set<string>;
  /** Entries that hit a rate or usage limit in this request; updated here. */
  limited?: Set<string>;
  failure: {
    message: string;
    headers?: Record<string, string | number | undefined>;
    /** A structured provider signal, preferred over the message text. */
    signal?: import("../../../server/agent/agent-sdk-types.js").ProviderLimitSignal;
    /** A usage reset Amble learned elsewhere (the account's live usage), for text without one. */
    resetsAt?: number;
  };
}

export interface CoordinatorOptions {
  lists: RoutingListStore;
  /** Host storage for which chats are routed and which services hold their history. */
  chats: RoutingChatStore;
  usage: RoutingUsageStore;
  catalog: RoutingConnectionCatalog;
  policy: RoutingPolicy;
  now?: () => number;
  /** Zone for reset times in notices and in clock-time errors. Defaults to the host zone. */
  timeZone?: string;
  /** Random source for the random strategy. Tests inject a deterministic value. */
  random?: () => number;
}

const STRATEGY_MODELS: readonly {
  strategy: AmbleRoutingStrategy;
  label: string;
  description: string;
}[] = [
  {
    strategy: "priority",
    label: "Priority",
    description:
      "Tries the list from the top and moves down when a connection fails or is used up.",
  },
  {
    strategy: "round-robin",
    label: "Round Robin",
    description: "Starts each new request on the next available connection in the list.",
  },
  {
    strategy: "random",
    label: "Random",
    description: "Starts each new request on a random available connection.",
  },
  {
    strategy: "least-used",
    label: "Least used",
    description: "Starts on the available connection Amble has used least.",
  },
  {
    strategy: "fill-first",
    label: "Fill first",
    description: "Keeps using the first available connection before moving down the list.",
  },
  {
    strategy: "auto",
    label: "Auto",
    description: "Picks the available connection with the most reported capacity left.",
  },
];

function connectionView(
  entry: AmbleRoutingEntry,
  connection: RoutingConnection | undefined,
  verdict: PolicyEntryVerdict | undefined,
): AmbleRoutingListSnapshot["connections"] extends (infer View)[] | undefined ? View : never {
  return {
    entryId: entry.id,
    available: connection?.available ?? false,
    ...(connection?.displayName ? { displayName: connection.displayName } : {}),
    ...(connection ? { service: connection.service } : {}),
    ...(connection ? { credentialClass: connection.credentialClass } : {}),
    ...(verdict ? { autoRotation: verdict.autoRotation } : {}),
    ...(verdict?.note ? { policyNote: verdict.note } : {}),
  };
}

/** A model-only failure benches the entry's pinned model; anything else benches the connection. */
function benchScope(
  entry: AmbleRoutingEntry,
  modelBench: boolean,
): { scopeKey: string; scope?: { providerId: string; modelId: string } } {
  if (!modelBench || !entry.modelId) return { scopeKey: entry.providerId };
  return {
    scopeKey: modelScopeKey(entry.providerId, entry.modelId),
    scope: { providerId: entry.providerId, modelId: entry.modelId },
  };
}

/** When a stored cooldown clears, else when a full live window resets; undefined when usable. */
function backAtOf(
  record: ConnectionUsageRecord | undefined,
  live: LiveConnectionReading | null,
  now: number,
): number | undefined {
  if (record?.resetsAt !== undefined && record.resetsAt > now) return record.resetsAt;
  if (live && (live.usedPct ?? 0) >= 100 && live.resetsAt > now) return live.resetsAt;
  return undefined;
}

function isoOrNull(at: number | undefined): string | null {
  return at !== undefined ? new Date(at).toISOString() : null;
}

/** The share of the provider limit already used, when the provider reported both numbers. */
function usedPercentOf(record: ConnectionUsageRecord | undefined): number | null {
  if (!record || record.remaining === undefined || record.limit === undefined || record.limit <= 0)
    return null;
  return roundPct((1 - record.remaining / record.limit) * 100);
}

function usageView(
  entry: AmbleRoutingEntry,
  record: ConnectionUsageRecord | undefined,
  until: number | null,
): AmbleRoutingUsageEntry {
  return {
    entryId: entry.id,
    providerId: entry.providerId,
    status: until === null ? "available" : "cooling_down",
    ...(until === null ? {} : { resetsAt: new Date(until).toISOString() }),
    ...(record?.reason && until !== null ? { reason: record.reason } : {}),
    ...(record?.remaining !== undefined ? { remaining: record.remaining } : {}),
    ...(record?.limit !== undefined ? { limit: record.limit } : {}),
    ...(record ? { observedAt: new Date(record.observedAt).toISOString() } : {}),
  };
}

/** The share a connection has used, when it is usable again, and when it is forecast to run out. */
export interface ConnectionUsage {
  usedPct: number | null;
  backAt: string | null;
  runsOutAt: string | null;
}

/** The fullest live window a turn reported on a connection. Times are epoch milliseconds. */
export interface LiveConnectionReading {
  usedPct: number | null;
  resetsAt: number;
  runsOutAt: number | null;
  observedAt: number;
}

/** Reads the live windows the host already holds in memory; never fetches. */
export interface LiveUsageReader {
  connections(): string[];
  read(connectionId: string): LiveConnectionReading | null;
}

function roundPct(value: number | null): number | null {
  return value === null || !Number.isFinite(value)
    ? null
    : Math.round(Math.max(0, Math.min(100, value)));
}

/**
 * Decides where a routed chat runs. It records only what real responses reported and never
 * contacts a provider. The AgentManager performs the switch and persists the notice.
 */
export class AmbleRoutingCoordinator {
  private readonly now: () => number;
  private readonly random: () => number;
  /** Liveness facts for the health snapshot. In memory only: a restart honestly starts blank. */
  private activity: {
    lastSuccessAt?: number;
    lastFailoverAt?: number;
    lastFailoverReason?: AmbleRoutingHealth["lastFailoverReason"];
  } = {};

  /** Which chats are routed. Decisions read this store, never chat labels. */
  readonly chats: RoutingChatStore;
  private accounts: RoutingAccounts | undefined;
  private liveUsage: LiveUsageReader | undefined;

  constructor(private readonly options: CoordinatorOptions) {
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
    this.chats = options.chats;
  }

  /** The clock cooldowns use, for a caller that keeps its own pause next to them. */
  currentTime(): number {
    return this.now();
  }

  list(): StoredRoutingList {
    return this.options.lists.get();
  }

  /**
   * The list a failover may use. A Bot's `amble.routing.backups` label narrows the host list to its
   * ordered ids; it never adds a connection, and an absent, empty or fully stale subset keeps the
   * host list. Starting and creating a chat always use the host list.
   */
  private listForFailover(chat: ChatRoutingState): StoredRoutingList {
    const host = this.list();
    if (!chat.backupEntryIds?.length) return host;
    const byId = new Map(host.entries.map((entry) => [entry.id, entry]));
    const entries: StoredRoutingList["entries"] = [];
    for (const id of chat.backupEntryIds) {
      const entry = byId.get(id);
      if (entry) entries.push(entry);
    }
    return entries.length > 0 ? { ...host, entries } : host;
  }

  /** Wired by the host, so a bench or a reset on a pool account applies to routing too. */
  withAccounts(accounts: RoutingAccounts): this {
    this.accounts = accounts;
    return this;
  }

  /** Throws RoutingListError for a list that is invalid, stale or cannot be written. */
  saveList(list: unknown, expectedRevision?: string): StoredRoutingList {
    return this.options.lists.save(list, expectedRevision);
  }

  /** The saved list with what the host knows about each entry's connection and policy. */
  listSnapshot(): AmbleRoutingListSnapshot {
    const list = this.list();
    const connections = this.connectionMap(list.entries);
    const verdicts = this.options.policy.evaluateList({ list, connections });
    const warnings = this.options.policy.listWarnings({ list, connections });
    const diagnostic = this.options.lists.diagnostic();
    return {
      ...list,
      ...(diagnostic ? { diagnostic } : {}),
      ...(warnings.length ? { warnings } : {}),
      connections: list.entries.map((entry) =>
        connectionView(
          entry,
          connections.get(entry.providerId),
          verdicts.find((candidate) => candidate.entryId === entry.id),
        ),
      ),
    };
  }

  usageEntries(): AmbleRoutingUsageEntry[] {
    const records = new Map(
      this.options.usage.snapshot().map((record) => [record.connectionId, record]),
    );
    return this.list().entries.map((entry) =>
      usageView(
        entry,
        records.get(entry.providerId) ??
          (entry.modelId ? records.get(modelScopeKey(entry.providerId, entry.modelId)) : undefined),
        this.coolingUntil(entry.providerId, entry.modelId),
      ),
    );
  }

  /** Wired by the host: the live windows turns reported, read from memory without fetching. */
  withLiveUsage(reader: LiveUsageReader): this {
    this.liveUsage = reader;
    return this;
  }

  /**
   * What the host already knows about one saved connection: the share used, when a limit it
   * reported clears, and when it is forecast to run out. Read-only; nothing contacts a provider.
   */
  connectionUsageFor(providerId: string): ConnectionUsage {
    const record = this.options.usage
      .snapshot()
      .find((candidate) => candidate.connectionId === providerId);
    const { usedPct, backAt, runsOutAt } = this.mergeUsage(
      record,
      this.liveUsage?.read(providerId) ?? null,
    );
    return { usedPct, backAt, runsOutAt };
  }

  /**
   * Every connection and model reading the host holds, for the model picker and the Waiting section.
   * Reference ids, percentages and times only; no label, key or provider output.
   */
  connectionUsage(): AmbleRoutingConnectionUsage[] {
    const records = this.options.usage.snapshot();
    const byConnection = new Map<string, ConnectionUsageRecord>();
    const readings: AmbleRoutingConnectionUsage[] = [];
    for (const record of records) {
      if (record.modelId && record.providerId) {
        const usage = this.mergeUsage(record, null);
        if (usage.usedPct !== null || usage.backAt !== null)
          readings.push({ providerId: record.providerId, modelId: record.modelId, ...usage });
      } else if (!record.connectionId.includes("#m:")) {
        byConnection.set(record.connectionId, record);
      }
    }
    const ids = new Set([...byConnection.keys(), ...(this.liveUsage?.connections() ?? [])]);
    for (const providerId of ids) {
      const usage = this.mergeUsage(
        byConnection.get(providerId),
        this.liveUsage?.read(providerId) ?? null,
      );
      if (usage.usedPct !== null || usage.backAt !== null || usage.runsOutAt !== null)
        readings.push({ providerId, ...usage });
    }
    return readings.sort(
      (left, right) =>
        left.providerId.localeCompare(right.providerId) ||
        (left.modelId ?? "").localeCompare(right.modelId ?? ""),
    );
  }

  /**
   * A stored cooldown says when it is back; otherwise a live window that is full says so. The
   * stored share wins over the live one, and a forecast is only shown while it is still usable.
   */
  private mergeUsage(
    record: ConnectionUsageRecord | undefined,
    live: LiveConnectionReading | null,
  ): ConnectionUsage & { observedAt?: string } {
    const now = this.now();
    const back = backAtOf(record, live, now);
    const forecast = live?.runsOutAt ?? undefined;
    const runsOut =
      back === undefined && forecast !== undefined && forecast > now ? forecast : undefined;
    const observed = Math.max(record?.observedAt ?? 0, live?.observedAt ?? 0);
    return {
      usedPct: usedPercentOf(record) ?? roundPct(live?.usedPct ?? null),
      backAt: isoOrNull(back),
      runsOutAt: isoOrNull(runsOut),
      ...(observed > 0 ? { observedAt: new Date(observed).toISOString() } : {}),
    };
  }

  /**
   * Small liveness snapshot: what is serving now, when routing last worked or moved, and what is
   * cooling down. Carries ids and reason codes only, never labels, keys or provider output.
   */
  health(): AmbleRoutingHealth {
    const list = this.list();
    const enabledEntries = list.entries.filter((entry) => entry.enabled !== false);
    const active = this.resolveCreation()?.entry;
    const { lastSuccessAt, lastFailoverAt, lastFailoverReason } = this.activity;
    const diagnostic = this.options.lists.diagnostic();
    return {
      generatedAt: new Date(this.now()).toISOString(),
      enabled: enabledEntries.length > 0,
      ...(active
        ? {
            activeEntryId: active.id,
            activeProviderId: active.providerId,
            ...(active.modelId ? { activeModelId: active.modelId } : {}),
          }
        : {}),
      coolingDownEntryIds: list.entries
        .filter((entry) => this.coolingUntil(entry.providerId, entry.modelId) !== null)
        .map((entry) => entry.id),
      allExhausted: enabledEntries.length > 0 && !active,
      ...(lastSuccessAt === undefined
        ? {}
        : { lastSuccessAt: new Date(lastSuccessAt).toISOString() }),
      ...(lastFailoverAt === undefined
        ? {}
        : { lastFailoverAt: new Date(lastFailoverAt).toISOString() }),
      ...(lastFailoverReason ? { lastFailoverReason } : {}),
      ...(diagnostic ? { errorCode: diagnostic.code } : {}),
    };
  }

  /** The entry a new request would use right now, or null when none can run. */
  activeEntryId(): string | null {
    return this.resolveCreation()?.entry.id ?? null;
  }

  /**
   * The `amble-routing` entry for the provider snapshot: one row per routing mode, no entry list.
   * Ready only when some entry can run now; otherwise unavailable with a reason that names no
   * entry or key.
   */
  providerEntry(): RoutingProviderEntry {
    const entries = this.list().entries;
    const enabled = entries.filter((entry) => entry.enabled !== false);
    const cooling = enabled
      .map((entry) => this.coolingUntil(entry.providerId, entry.modelId))
      .filter((until): until is number => until !== null);
    const base = {
      provider: AMBLE_ROUTING_PROVIDER_ID,
      enabled: true,
      label: "Amble Routing",
      description: "Uses your saved routing list. Choose how Amble starts each request.",
    } as const;
    if (this.resolveCreation("priority"))
      return {
        ...base,
        status: "ready",
        models: STRATEGY_MODELS.map(({ strategy, label, description }) => ({
          provider: AMBLE_ROUTING_PROVIDER_ID,
          id: ambleRoutingModelId(strategy),
          label,
          description,
          isDefault: strategy === "priority",
        })),
        modes: [],
      };
    let error = "No routing connection is available. Check your saved keys and logins.";
    if (entries.length === 0) error = "Add connections to Amble Routing in Settings first.";
    else if (enabled.length === 0) error = "Every routing entry is turned off.";
    else if (cooling.length > 0)
      error = `Every routing connection is cooling down or needs attention. The earliest reset is ${formatResetTime(
        Math.min(...cooling),
        { now: this.now(), timeZone: this.options.timeZone },
      )}.`;
    return { ...base, status: "unavailable", error, models: [], modes: [] };
  }

  /** Provider, model and labels for a routed chat being created. Null when none can run. */
  resolveCreationStart(strategy: AmbleRoutingStrategy = "priority"): RoutingStart | null {
    const target = this.resolveCreation(strategy);
    if (!target) return null;
    // Round-robin and least-used choose from what Amble was asked to run before.
    if (strategy === "round-robin" || strategy === "least-used")
      this.options.usage.recordSelection(target.connection.providerId);
    return {
      providerId: target.entry.providerId,
      modelId: target.entry.modelId,
      modeId: target.entry.defaultModeId,
      strategy,
      enrollment: { entryId: target.entry.id, service: target.connection.service, strategy },
    };
  }

  /** The first usable entry for a chat that is being created. Null when none can run. */
  resolveCreation(strategy: AmbleRoutingStrategy = "priority"): RoutingTarget | null {
    const selection = this.select(
      { currentEntryId: null, usedServices: new Set(), strategy },
      "top",
      new Set(),
      undefined,
      new Set(),
      this.preferredEntryId(strategy),
    );
    return selection.kind === "entry" ? this.targetOf(selection) : null;
  }

  /**
   * Run at the start of a request. Priority honors `returnToTopWhenReset`; every other mode picks
   * its starting entry from the list, and a failure always continues down the ordered list.
   */
  planRequestStart(chat: ChatRoutingState): RequestStartPlan {
    const strategy = chat.strategy ?? "priority";
    const list = this.list();
    const current = list.entries.find((entry) => entry.id === chat.currentEntryId);
    const stays = current && this.usable(current);
    if (strategy === "priority" && stays && list.returnToTopWhenReset === false)
      return { kind: "stay" };
    const selection = this.select(
      chat,
      "top",
      chat.pausedEntryIds ?? new Set(),
      undefined,
      new Set(),
      strategy === "priority" || strategy === "fill-first"
        ? undefined
        : this.preferredEntryId(strategy),
    );
    if (selection.kind === "none") return stays ? { kind: "stay" } : { kind: "unavailable" };
    if (selection.mode === "none") {
      if (strategy === "round-robin" || strategy === "least-used")
        this.options.usage.recordSelection(selection.connection.providerId);
      return { kind: "stay" };
    }
    const target = this.targetOf(selection);
    if (strategy === "round-robin" || strategy === "least-used")
      this.options.usage.recordSelection(target.connection.providerId);
    const from = current && this.noticeEntry(list.entries, current);
    let notice = "";
    if (from) {
      const to = this.noticeEntry(list.entries, target.entry);
      notice =
        strategy === "priority"
          ? returnedToTopNotice({ from, to })
          : strategySwitchNotice({ from, to });
    }
    return {
      kind: "switch",
      target,
      mode: selection.mode,
      notice,
    };
  }

  private isSwitchableFailure(failure: {
    message: string;
    signal?: import("../../../server/agent/agent-sdk-types.js").ProviderLimitSignal;
  }): boolean {
    return failure.signal !== undefined || isRoutingSwitchableFailure(failure.message);
  }

  /**
   * Run when the entry the chat is on failed a request. `attempted` holds the entries already
   * tried for this request, including the one that just failed.
   */
  planFailover(input: FailoverInput): FailoverPlan {
    if (!this.isSwitchableFailure(input.failure)) return { kind: "ignore" };
    const list = this.listForFailover(input.chat);
    const current = list.entries.find((entry) => entry.id === input.chat.currentEntryId);
    const recovery = planPoolRecovery({
      message: input.failure.message,
      now: this.now(),
      model: current?.modelId,
    });
    // An aggregator throttling its own upstream hits every key behind it; do not rotate.
    if (recovery.action === "defer-fallback") return { kind: "ignore" };
    const info = withLearnedReset(this.parse(input.failure), input.failure.resetsAt);
    const limited = input.limited ?? new Set<string>();
    if (current) {
      input.attempted.add(current.id);
      if (info.reason === "rate" || info.reason === "usage") limited.add(current.id);
      // A failure that reported no reset time still backs off, so return-to-top cannot send the
      // next request straight back to a broken key.
      // A failure that blames one model benches that model only; the key's other models stay
      // usable. Without a pinned model on the entry there is nothing narrower than the connection.
      const bench = recovery.action === "rotate" ? recovery.bench : undefined;
      const modelBench = blamesModelOnly(info, bench);
      const { scopeKey, scope } = benchScope(current, modelBench);
      // A revoked or suspended grant and a plan without the model do not clear on a timer; hold
      // them for the longest bench the store keeps until the person signs in again or resets.
      const longBench = bench?.status === "dead" || bench?.reason === "entitlement";
      const resetsAt = longBench
        ? this.now() + MAX_COOLDOWN_MS
        : (info.resetsAt ??
          this.now() + fallbackCooldownMs(info.reason, this.options.usage.streakOf(scopeKey)));
      this.options.usage.recordFailure(scopeKey, {
        reason: info.reason,
        resetsAt: this.benchInPool(current, input.failure.message, modelBench, resetsAt),
        ...(info.resetsAt !== undefined ? { reportedResetAt: info.resetsAt } : {}),
        ...monthlyLimit(input.failure),
        ...(info.remaining !== undefined ? { remaining: info.remaining } : {}),
        ...(info.limit !== undefined ? { limit: info.limit } : {}),
        ...(scope ? { scope } : {}),
      });
    }
    this.activity = {
      ...this.activity,
      lastFailoverAt: this.now(),
      lastFailoverReason: info.reason,
    };
    return this.chooseFailover(input, info);
  }

  /**
   * The next entry after the one `planFailover` chose could not be started, for the same failed
   * turn. That failure is already recorded, so this only chooses.
   */
  planNextFailover(input: FailoverInput): FailoverPlan {
    return this.chooseFailover(
      input,
      withLearnedReset(this.parse(input.failure), input.failure.resetsAt),
    );
  }

  private chooseFailover(input: FailoverInput, info: LimitInfo): FailoverPlan {
    const list = this.listForFailover(input.chat);
    const current = list.entries.find((entry) => entry.id === input.chat.currentEntryId);
    const failed = current ? this.noticeEntry(list.entries, current) : null;
    const choose = (skip: ReadonlySet<string>) =>
      this.select(
        input.chat,
        "after-current",
        skip,
        info,
        input.limited ?? new Set(),
        undefined,
        "failover",
      );
    const paused = input.chat.pausedEntryIds;
    let selection = choose(paused ? new Set([...input.attempted, ...paused]) : input.attempted);
    // Better to try an entry that failed to start a moment ago than to give up on the request.
    if (paused?.size && (selection.kind === "none" || selection.mode === "none"))
      selection = choose(input.attempted);
    const format = { now: this.now(), timeZone: this.options.timeZone };
    if (selection.kind === "none" || selection.mode === "none") {
      const fallback = failed ?? { index: 0, entry: { id: "", providerId: "" } };
      return {
        kind: "stop",
        notice: exhaustedNotice({
          failed: fallback,
          reason: info.reason,
          message: input.failure.message,
          resetsAt: info.resetsAt,
          nextResetAt: selection.kind === "none" ? selection.nextResetAt : null,
          skippedForConsent: selection.skipped.some((skip) => skip.reason === "consent"),
          format,
        }),
      };
    }
    const target = this.targetOf(selection);
    return {
      kind: "switch",
      target,
      mode: selection.mode,
      failed,
      notice: switchedNotice({
        failed,
        next: this.noticeEntry(list.entries, target.entry),
        reason: info.reason,
        message: input.failure.message,
        resetsAt: info.resetsAt,
        format,
        fork: selection.mode === "fork",
      }),
    };
  }

  /**
   * The accounts this chat is waiting on when its whole list is limited, each with the reset its
   * provider reported. Null when any entry can run now or is waiting for something other than a
   * limit. Entries rejected for sign-in are left out. Reads saved state only.
   */
  limitedAccounts(chat: ChatRoutingState): RoutingLimitedAccount[] | null {
    const list = this.listForFailover(chat);
    const connections = this.connectionMap(list.entries);
    const limitedEntryIds = new Set(
      list.entries
        .filter((entry) => {
          const reason = this.coolingReason(entry.providerId, entry.modelId);
          return reason === "rate" || reason === "usage";
        })
        .map((entry) => entry.id),
    );
    const eligible = eligibleEntries({
      list,
      connections,
      verdicts: this.options.policy.evaluateList({ list, connections }),
      policy: this.options.policy,
      usedServices: chat.usedServices,
      currentEntryId: chat.currentEntryId,
      failure: { reason: "usage" },
      limitedEntryIds,
    });
    const accounts: RoutingLimitedAccount[] = [];
    for (const entry of eligible) {
      if (this.coolingUntil(entry.providerId, entry.modelId) === null) return null;
      const waiting = waitingReason(this.coolingReason(entry.providerId, entry.modelId));
      if (waiting === "authentication") continue;
      if (!waiting) return null;
      const reported = this.options.usage.reportedLimit(entry.providerId, entry.modelId);
      accounts.push({
        name:
          entry.label?.trim() ||
          connections.get(entry.providerId)?.displayName ||
          entry.modelId ||
          entry.providerId,
        reason: reported?.reason ?? waiting,
        ...(reported ? { resetsAt: reported.resetsAt } : {}),
      });
    }
    return accounts;
  }

  /**
   * A request on this connection completed. Its cooldown record is stale unless another chat wrote
   * it after this request started (`requestStartedAt`).
   */
  recordSuccess(
    providerId: string,
    options: {
      requestStartedAt?: number;
      /** The model the request ran on; clears that model's own cooldown too. */
      modelId?: string;
      headers?: Record<string, string | number | undefined>;
    } = {},
  ): void {
    this.options.usage.recordSuccess(providerId, options.requestStartedAt);
    if (options.modelId)
      this.options.usage.recordSuccess(
        modelScopeKey(providerId, options.modelId),
        options.requestStartedAt,
      );
    this.activity = { ...this.activity, lastSuccessAt: this.now() };
    const headers = options.headers;
    if (headers) {
      const info = parseLimitInfo({ message: "", headers, now: this.now() });
      if (info.remaining !== undefined || info.limit !== undefined)
        this.options.usage.recordUsage(providerId, {
          ...(info.remaining !== undefined ? { remaining: info.remaining } : {}),
          ...(info.limit !== undefined ? { limit: info.limit } : {}),
        });
    }
  }

  /** A routed chat's turn completed; its model (when pinned) clears its own cooldown too. */
  recordAgentSuccess(
    agent: { provider: string; config: { model?: string } },
    requestStartedAt?: number,
  ): void {
    this.recordSuccess(agent.provider, {
      ...(requestStartedAt !== undefined ? { requestStartedAt } : {}),
      ...(agent.config.model ? { modelId: agent.config.model } : {}),
    });
  }

  private parse(failure: {
    message: string;
    headers?: Record<string, string | number | undefined>;
    signal?: import("../../../server/agent/agent-sdk-types.js").ProviderLimitSignal;
  }): LimitInfo {
    return parseLimitInfo({
      message: failure.message,
      headers: failure.headers,
      signal: failure.signal,
      now: this.now(),
      timeZone: this.options.timeZone,
    });
  }

  /** The later of routing's own cooldown and the pool's bench, or null when neither holds. */
  private coolingUntil(providerId: string, modelId?: string): number | null {
    const own = this.options.usage.entryCoolingDownUntil(providerId, modelId);
    const pooled = this.accounts?.cooling(providerId, modelId);
    if (!pooled) return own;
    const until = Math.min(pooled.until, this.now() + MAX_COOLDOWN_MS);
    return own === null ? until : Math.max(own, until);
  }

  private coolingReason(providerId: string, modelId?: string): string | undefined {
    return (
      this.options.usage.entryCoolingReason(providerId, modelId) ??
      this.accounts?.cooling(providerId, modelId)?.reason
    );
  }

  /**
   * Put a failure's bench on the pool entry, which is then the one record of it, so Reset status
   * there clears it. Returns the cooldown routing should record itself: already over when the pool
   * took the bench (routing keeps only the reason), else `until`.
   */
  private benchInPool(
    entry: AmbleRoutingEntry,
    message: string,
    modelOnly: boolean,
    until: number,
  ): number {
    // Routing moves on after a first rate limit, so the pool benches it at once.
    const plan = planPoolRecovery({
      message,
      now: this.now(),
      retriedSame: true,
      ...(entry.modelId ? { model: entry.modelId } : {}),
    });
    if (plan.action !== "rotate" && plan.action !== "refresh-then-rotate") return until;
    const bench = {
      ...plan.bench,
      scope: modelOnly && entry.modelId ? ("model" as const) : ("credential" as const),
      ttlMs: plan.bench.status === "dead" ? null : Math.max(0, until - this.now()),
    };
    const taken = this.accounts?.recordBench(entry.providerId, bench, entry.modelId);
    return taken === true ? this.now() : until;
  }

  private connectionMap(entries: readonly AmbleRoutingEntry[]): Map<string, RoutingConnection> {
    const map = new Map<string, RoutingConnection>();
    for (const entry of entries) {
      const connection = this.options.catalog.describe(entry.providerId);
      if (connection) map.set(entry.providerId, connection);
    }
    return map;
  }

  private usable(entry: AmbleRoutingEntry): boolean {
    return (
      entry.enabled !== false &&
      Boolean(this.options.catalog.describe(entry.providerId)?.available) &&
      this.coolingUntil(entry.providerId, entry.modelId) === null
    );
  }

  private select(
    chat: ChatRoutingState,
    scan: "top" | "after-current",
    attempted: ReadonlySet<string>,
    failure?: LimitInfo,
    limited: ReadonlySet<string> = new Set(),
    preferredEntryId?: string,
    scope: "host" | "failover" = "host",
  ): EntrySelection {
    const list = scope === "failover" ? this.listForFailover(chat) : this.list();
    const connections = this.connectionMap(list.entries);
    // Entries that hit a rate or usage limit in this request, or are cooling down from one now.
    const limitedEntryIds = new Set(limited);
    for (const entry of list.entries) {
      const reason = this.coolingReason(entry.providerId, entry.modelId);
      if (reason === "rate" || reason === "usage") limitedEntryIds.add(entry.id);
    }
    const verdicts: PolicyEntryVerdict[] = this.options.policy.evaluateList({ list, connections });
    return selectEntry({
      list,
      connections,
      verdicts,
      policy: this.options.policy,
      coolingDownUntil: (providerId, modelId) => this.coolingUntil(providerId, modelId),
      attempted,
      usedServices: chat.usedServices,
      currentEntryId: chat.currentEntryId,
      scan,
      limitedEntryIds,
      ...(preferredEntryId ? { preferredEntryId } : {}),
      ...(failure ? { failure: { reason: failure.reason } } : {}),
    });
  }

  /** The entry a mode starts on, from the entries that can run right now. */
  private preferredEntryId(strategy: AmbleRoutingStrategy): string | undefined {
    if (strategy === "priority" || strategy === "fill-first") return undefined;
    const candidates = this.list().entries.filter((entry) => this.usable(entry));
    if (candidates.length === 0) return undefined;
    switch (strategy) {
      case "round-robin":
        return candidates.reduce((best, entry) =>
          this.options.usage.selectionOf(entry.providerId).lastSelectedAt <
          this.options.usage.selectionOf(best.providerId).lastSelectedAt
            ? entry
            : best,
        ).id;
      case "least-used":
        return candidates.reduce((best, entry) =>
          this.options.usage.selectionOf(entry.providerId).count <
          this.options.usage.selectionOf(best.providerId).count
            ? entry
            : best,
        ).id;
      case "random": {
        const index = Math.min(
          candidates.length - 1,
          Math.floor(this.random() * candidates.length),
        );
        return candidates[index]?.id;
      }
      case "auto":
        return candidates.reduce((best, entry) => {
          const ratio = this.options.usage.remainingRatio(entry.providerId) ?? -1;
          const bestRatio = this.options.usage.remainingRatio(best.providerId) ?? -1;
          return ratio > bestRatio ? entry : best;
        }).id;
    }
    return undefined;
  }

  private targetOf(selection: Extract<EntrySelection, { kind: "entry" }>): RoutingTarget {
    return { entry: selection.entry, index: selection.index, connection: selection.connection };
  }

  private noticeEntry(
    entries: readonly AmbleRoutingEntry[],
    entry: AmbleRoutingEntry,
  ): NoticeEntry {
    return {
      index: entries.findIndex((candidate) => candidate.id === entry.id),
      entry,
      connection: this.options.catalog.describe(entry.providerId),
    };
  }
}

/** A usage limit whose text named no time takes the reset Amble learned elsewhere. */
function withLearnedReset(info: LimitInfo, learned: number | undefined): LimitInfo {
  return info.reason === "usage" && info.resetsAt === undefined && learned !== undefined
    ? { ...info, resetsAt: learned }
    : info;
}
