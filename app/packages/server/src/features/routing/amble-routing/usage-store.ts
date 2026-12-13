import { createHash } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import type { RoutingFailureReason } from "./limit-info.js";
import { copyAside, readJsonFileTolerant, writeJsonFileAtomic } from "./json-file.js";

const CURRENT_SCHEMA = 1;
/** No provider limit resets further out than a week or so; a longer value is a misread. */
export const MAX_COOLDOWN_MS = 8 * 24 * 3_600_000;
/** How far ahead a monthly limit's reported reset is believed: the longest month and a day. */
export const MAX_MONTHLY_RESET_MS = 32 * 24 * 3_600_000;
/** Consecutive-failure counts expire after a day without a failure. */
const STREAK_TTL_MS = 24 * 3_600_000;

const UsageRecord = z.object({
  connectionId: z.string().min(1).max(200),
  /** The saved connection this record belongs to, for a model-scoped record too. */
  providerId: z.string().min(1).max(200).optional(),
  /** Present when the failure or reading belongs to one model on the connection. */
  modelId: z.string().min(1).max(200).optional(),
  reason: z.enum(["usage", "rate", "authentication", "error"]).optional(),
  /** Epoch ms. Cooling down only while this is in the future. */
  resetsAt: z.number().optional(),
  remaining: z.number().optional(),
  limit: z.number().optional(),
  observedAt: z.number(),
});
const Streak = z.object({
  connectionId: z.string().min(1).max(200),
  count: z.number(),
  at: z.number(),
});
const Selection = z.object({
  connectionId: z.string().min(1).max(200),
  count: z.number(),
  lastSelectedAt: z.number(),
});
/** A limit with the reset its provider reported, kept even when the pool holds the cooldown. */
const ReportedLimit = z.object({
  connectionId: z.string().min(1).max(200),
  reason: z.enum(["usage", "rate"]),
  resetsAt: z.number(),
  observedAt: z.number(),
});
const State = z.object({
  schemaVersion: z.literal(CURRENT_SCHEMA),
  records: z.array(UsageRecord).max(500),
  streaks: z.array(Streak).max(500).optional(),
  selections: z.array(Selection).max(500).optional(),
  reportedLimits: z.array(ReportedLimit).max(500).optional(),
});
const VersionOnly = z.object({ schemaVersion: z.number() });
export type ConnectionUsageRecord = z.infer<typeof UsageRecord>;
export type ReportedUsageLimit = z.infer<typeof ReportedLimit>;

/**
 * Store key for a cooldown that applies to one model on one connection. The model id is hashed so
 * the key always fits the 200-character id bound and the file keeps its existing shape.
 */
export function modelScopeKey(connectionId: string, modelId: string): string {
  const digest = createHash("sha256").update(modelId).digest("hex").slice(0, 16);
  return `${connectionId.slice(0, 170)}#m:${digest}`;
}

export interface UsageObservation {
  reason?: RoutingFailureReason;
  resetsAt?: number;
  /** The reset the provider itself reported; absent for a host-chosen fallback bench. */
  reportedResetAt?: number;
  /** The limit that refused is a monthly one, so its reported reset may be weeks ahead. */
  monthly?: boolean;
  remaining?: number;
  limit?: number;
  /** Set when the record is about one model rather than the whole connection. */
  scope?: { providerId: string; modelId: string };
}

export interface UsageStoreOptions {
  /** Directory the host keeps its state in. */
  home: string;
  now?: () => number;
}

/**
 * What real provider responses said about each saved connection. Keyed by connection id because
 * limits belong to the key or login. Nothing here is fetched: the store records only what a
 * user request already returned, so it never causes provider traffic.
 *
 * Opening never throws. A file it cannot read is copied aside and replaced by an empty store; a
 * file written by a newer Amble is used in memory but never written over.
 */
export class RoutingUsageStore {
  private readonly file: string;
  private readonly now: () => number;
  private records = new Map<string, ConnectionUsageRecord>();
  private streaks = new Map<string, { count: number; at: number }>();
  private selections = new Map<string, { count: number; lastSelectedAt: number }>();
  private limits = new Map<string, ReportedUsageLimit>();
  private persistDisabled = false;

  constructor(options: UsageStoreOptions) {
    this.file = path.join(options.home, "amble-routing-usage.json");
    this.now = options.now ?? Date.now;
    const read = readJsonFileTolerant(this.file);
    if (read.kind === "missing") return;
    if (read.kind === "ok") {
      const version = VersionOnly.safeParse(read.value);
      if (version.success && version.data.schemaVersion > CURRENT_SCHEMA) {
        this.persistDisabled = true;
        return;
      }
      const parsed = State.safeParse(read.value);
      if (parsed.success) {
        for (const record of parsed.data.records)
          this.records.set(record.connectionId, this.clamp(record));
        for (const streak of parsed.data.streaks ?? [])
          this.streaks.set(streak.connectionId, { count: streak.count, at: streak.at });
        for (const selection of parsed.data.selections ?? [])
          this.selections.set(selection.connectionId, {
            count: selection.count,
            lastSelectedAt: selection.lastSelectedAt,
          });
        for (const limit of parsed.data.reportedLimits ?? [])
          this.limits.set(limit.connectionId, limit);
        return;
      }
    }
    // Unreadable usage data only costs a repeated first failure; keep a copy and start empty.
    if (copyAside(this.file, this.now()) === null) this.persistDisabled = true;
  }

  /** A failed real request. A record without a reset time never cools the connection down. */
  recordFailure(connectionId: string, observation: UsageObservation): void {
    const streak = this.streakOf(connectionId);
    this.streaks.set(connectionId, { count: streak + 1, at: this.now() });
    this.noteReportedLimit(connectionId, observation);
    this.set(connectionId, observation);
  }

  /** Remaining or limit data returned by a request. */
  recordUsage(connectionId: string, observation: UsageObservation): void {
    this.set(connectionId, observation);
  }

  /**
   * A request succeeded. Its cooldown record is stale only if it was written before that request
   * started; a limit another chat hit while this one was running must stay.
   */
  recordSuccess(connectionId: string, requestStartedAt?: number): void {
    this.streaks.delete(connectionId);
    const record = this.records.get(connectionId);
    if (record && (requestStartedAt === undefined || record.observedAt <= requestStartedAt))
      this.records.delete(connectionId);
    const limit = this.limits.get(connectionId);
    if (limit && (requestStartedAt === undefined || limit.observedAt <= requestStartedAt))
      this.limits.delete(connectionId);
    this.persist();
  }

  /** Consecutive failures since the last success, for growing a fallback backoff. */
  streakOf(connectionId: string): number {
    const streak = this.streaks.get(connectionId);
    return streak && this.now() - streak.at < STREAK_TTL_MS ? streak.count : 0;
  }

  /** Remember that a routed request started on this connection, for round-robin and least-used. */
  recordSelection(connectionId: string): void {
    const previous = this.selections.get(connectionId);
    this.selections.set(connectionId, {
      count: (previous?.count ?? 0) + 1,
      lastSelectedAt: this.now(),
    });
    if (this.selections.size > 500) {
      const oldest = [...this.selections.entries()].sort(
        ([, a], [, b]) => a.lastSelectedAt - b.lastSelectedAt,
      )[0];
      if (oldest) this.selections.delete(oldest[0]);
    }
    this.prune();
    this.persist();
  }

  /** Selection count and last selection time, or zeroes when the connection was never used. */
  selectionOf(connectionId: string): { count: number; lastSelectedAt: number } {
    return this.selections.get(connectionId) ?? { count: 0, lastSelectedAt: 0 };
  }

  /** Known remaining share of the provider limit, or null when the provider has not reported it. */
  remainingRatio(connectionId: string): number | null {
    const record = this.records.get(connectionId);
    if (record?.remaining === undefined || record.limit === undefined || record.limit <= 0)
      return null;
    return record.remaining / record.limit;
  }

  /** Epoch ms the connection is usable again, or null when it is not cooling down. */
  coolingDownUntil(connectionId: string): number | null {
    this.prune();
    const record = this.records.get(connectionId);
    return record?.resetsAt !== undefined && record.resetsAt > this.now() ? record.resetsAt : null;
  }

  /** Why the connection is cooling down, or null. */
  coolingReason(connectionId: string): RoutingFailureReason | null {
    return this.coolingDownUntil(connectionId) === null
      ? null
      : (this.records.get(connectionId)?.reason ?? null);
  }

  /**
   * A routing entry is a connection plus an optional model. It waits for the later of the
   * connection's cooldown and its own model's cooldown, so a failure that blamed one model never
   * benches the sibling models on the same key.
   */
  entryCoolingDownUntil(connectionId: string, modelId?: string): number | null {
    const connection = this.coolingDownUntil(connectionId);
    const model = modelId ? this.coolingDownUntil(modelScopeKey(connectionId, modelId)) : null;
    if (connection === null) return model;
    return model === null ? connection : Math.max(connection, model);
  }

  /** Why the entry is cooling down, preferring the connection-wide reason. */
  entryCoolingReason(connectionId: string, modelId?: string): RoutingFailureReason | null {
    return (
      this.coolingReason(connectionId) ??
      (modelId ? this.coolingReason(modelScopeKey(connectionId, modelId)) : null)
    );
  }

  /**
   * The latest reset a provider reported for this entry's connection or model that is still ahead.
   * It says nothing about whether the entry can run now; the cooldown does.
   */
  reportedLimit(connectionId: string, modelId?: string): ReportedUsageLimit | null {
    this.prune();
    const limits = [
      this.limits.get(connectionId),
      modelId ? this.limits.get(modelScopeKey(connectionId, modelId)) : undefined,
    ].filter((limit): limit is ReportedUsageLimit => limit !== undefined);
    return limits.sort((a, b) => b.resetsAt - a.resetsAt)[0] ?? null;
  }

  snapshot(): ConnectionUsageRecord[] {
    this.prune();
    return [...this.records.values()];
  }

  private clamp(record: ConnectionUsageRecord): ConnectionUsageRecord {
    const ceiling = this.now() + MAX_COOLDOWN_MS;
    return record.resetsAt !== undefined && record.resetsAt > ceiling
      ? { ...record, resetsAt: ceiling }
      : record;
  }

  /** A newer failure replaces what an earlier one reported, including with nothing. */
  private noteReportedLimit(connectionId: string, observation: UsageObservation): void {
    const { reason, reportedResetAt, monthly } = observation;
    this.limits.delete(connectionId);
    if ((reason !== "usage" && reason !== "rate") || reportedResetAt === undefined) return;
    this.limits.set(connectionId, {
      connectionId,
      reason,
      resetsAt: Math.min(
        reportedResetAt,
        this.now() + (monthly ? MAX_MONTHLY_RESET_MS : MAX_COOLDOWN_MS),
      ),
      observedAt: this.now(),
    });
  }

  private set(connectionId: string, observation: UsageObservation): void {
    const record: ConnectionUsageRecord = {
      connectionId,
      observedAt: this.now(),
      ...(observation.scope
        ? { providerId: observation.scope.providerId, modelId: observation.scope.modelId }
        : {}),
    };
    for (const key of ["reason", "resetsAt", "remaining", "limit"] as const) {
      if (observation[key] !== undefined) Object.assign(record, { [key]: observation[key] });
    }
    this.records.set(connectionId, this.clamp(record));
    this.prune();
    this.persist();
  }

  /** Entries expire at their reset time. */
  private prune(): void {
    const now = this.now();
    let changed = false;
    for (const [id, record] of this.records) {
      if (record.resetsAt !== undefined && record.resetsAt <= now) {
        this.records.delete(id);
        changed = true;
      }
    }
    for (const [id, streak] of this.streaks) {
      if (now - streak.at >= STREAK_TTL_MS) {
        this.streaks.delete(id);
        changed = true;
      }
    }
    for (const [id, limit] of this.limits) {
      if (limit.resetsAt <= now) {
        this.limits.delete(id);
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  private persist(): void {
    if (this.persistDisabled) return;
    try {
      writeJsonFileAtomic(this.file, {
        schemaVersion: CURRENT_SCHEMA,
        records: [...this.records.values()],
        streaks: [...this.streaks].map(([connectionId, streak]) => ({
          connectionId,
          count: streak.count,
          at: streak.at,
        })),
        selections: [...this.selections]
          .map(([connectionId, selection]) => ({
            connectionId,
            count: selection.count,
            lastSelectedAt: selection.lastSelectedAt,
          }))
          .slice(0, 500),
        reportedLimits: [...this.limits.values()].slice(0, 500),
      });
    } catch {
      // Persistence is best effort; in-memory cooldowns still apply for this run.
    }
  }
}
