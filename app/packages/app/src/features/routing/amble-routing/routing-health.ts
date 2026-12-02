import type { AmbleRoutingEntry, AmbleRoutingHealth, AmbleRoutingUsageEntry } from "./types";

/** The usage read runs every 15 seconds; three missed reads make the snapshot stale. */
export const HEALTH_STALE_AFTER_MS = 45_000;
/** A failover this recent is still shown as "moved", so a quiet recovery is not hidden. */
export const FAILOVER_WINDOW_MS = 10 * 60_000;

export type RoutingFailoverReason = NonNullable<AmbleRoutingHealth["lastFailoverReason"]>;

export type RoutingHealthStatus =
  | { kind: "running"; entryId?: string }
  | { kind: "failing_over"; entryId: string | null; reason: RoutingFailoverReason }
  | { kind: "exhausted" }
  | { kind: "paused" }
  | { kind: "unavailable"; cause: "unsupported" | "stale" | "unreachable" | "error" };

export interface RoutingHealthInput {
  /** The latest snapshot, or undefined when the host never sent one. */
  health: AmbleRoutingHealth | undefined;
  /** Client clock when `health` arrived. */
  receivedAtMs: number | undefined;
  /** True when the most recent read failed. */
  readFailed: boolean;
  /** True once a usage read succeeded; separates an older host from a first read in flight. */
  readSucceeded: boolean;
  nowMs: number;
}

/**
 * Only a fresh snapshot can say "running". A host that never sends one, a failed or overdue read
 * and a reported routing error all read as unavailable instead of healthy.
 */
export function deriveRoutingHealth(input: RoutingHealthInput): RoutingHealthStatus {
  const { health, receivedAtMs, nowMs } = input;
  if (!health || receivedAtMs === undefined) {
    return { kind: "unavailable", cause: input.readSucceeded ? "unsupported" : "unreachable" };
  }
  if (input.readFailed) return { kind: "unavailable", cause: "unreachable" };
  if (nowMs - receivedAtMs > HEALTH_STALE_AFTER_MS) {
    return { kind: "unavailable", cause: "stale" };
  }
  if (health.errorCode) return { kind: "unavailable", cause: "error" };
  if (!health.enabled) return { kind: "paused" };
  if (health.allExhausted) return { kind: "exhausted" };
  const movedAt = health.lastFailoverAt ? Date.parse(health.lastFailoverAt) : Number.NaN;
  const generatedAt = Date.parse(health.generatedAt);
  if (
    health.lastFailoverReason &&
    Number.isFinite(movedAt) &&
    Number.isFinite(generatedAt) &&
    generatedAt - movedAt <= FAILOVER_WINDOW_MS
  ) {
    return {
      kind: "failing_over",
      entryId: health.activeEntryId ?? null,
      reason: health.lastFailoverReason,
    };
  }
  return { kind: "running", ...(health.activeEntryId ? { entryId: health.activeEntryId } : {}) };
}

export type PickerRowState =
  | { kind: "serving" }
  | { kind: "cooling_down"; resetsAt?: string; reason?: AmbleRoutingUsageEntry["reason"] }
  | { kind: "off" }
  | { kind: "ready" };

export interface PickerRow {
  id: string;
  position: number;
  name: string;
  state: PickerRowState;
}

/**
 * Priority-ordered rows for the picker. "Serving" is marked only when the health status is fresh
 * (running or failing over), so an older host or stale snapshot lists the accounts unmarked.
 */
export function buildPickerRows(input: {
  entries: readonly AmbleRoutingEntry[];
  usage: readonly AmbleRoutingUsageEntry[];
  status: RoutingHealthStatus;
}): PickerRow[] {
  const servingId =
    input.status.kind === "running" || input.status.kind === "failing_over"
      ? input.status.entryId
      : undefined;
  return input.entries.map((entry, index) => {
    const usage = input.usage.find((item) => item.entryId === entry.id);
    let state: PickerRowState = { kind: "ready" };
    if (entry.enabled === false) state = { kind: "off" };
    else if (entry.id === servingId) state = { kind: "serving" };
    else if (usage?.status === "cooling_down") {
      state = {
        kind: "cooling_down",
        ...(usage.resetsAt ? { resetsAt: usage.resetsAt } : {}),
        ...(usage.reason ? { reason: usage.reason } : {}),
      };
    }
    return {
      id: entry.id,
      position: index + 1,
      name: entry.label ?? entry.modelId ?? entry.providerId,
      state,
    };
  });
}
