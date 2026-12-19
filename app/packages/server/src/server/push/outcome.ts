// Adapted from Hermes Conduit, notifier cron_push_outcomes.py (MIT),
// github.com/kaishi00/hermes-conduit-notifier at e3a0af4, Copyright (c) 2026 Hermes Conduit,
// and changed for Amble.
// The precedence rules for combining per-device delivery results are the same;
// Amble keeps the result on its schedule run rather than in a separate store.
import type {
  ScheduleRunPushOutcome,
  ScheduleRunPushOutcomeKind,
} from "@getpaseo/protocol/schedule/types";

export interface PushDeviceOutcome {
  outcome: ScheduleRunPushOutcomeKind;
  reason?: string;
  at?: string;
}

export const PUSH_OUTCOME_STALE_MS = 10 * 60 * 1000;

const FINAL: ReadonlySet<ScheduleRunPushOutcomeKind> = new Set([
  "delivered",
  "muted",
  "failed",
  "uncertain",
]);
const PRECEDENCE: readonly ScheduleRunPushOutcomeKind[] = [
  "delivered",
  "pending",
  "uncertain",
  "muted",
  "failed",
];

function stale(device: PushDeviceOutcome, nowMs: number): PushDeviceOutcome {
  if (device.outcome !== "pending") return device;
  const at = device.at ? Date.parse(device.at) : Number.NaN;
  if (Number.isFinite(at) && nowMs - at <= PUSH_OUTCOME_STALE_MS) return device;
  return { outcome: "uncertain", reason: "host_stopped", at: device.at };
}

/**
 * One run's outcome across its devices: any delivered wins, then pending,
 * uncertain, muted, and failed last, so a failure means no device got it or
 * may have. A device left pending past the stale window never finished.
 */
export function combinePushDeviceOutcomes(
  devices: Readonly<Record<string, PushDeviceOutcome>>,
  nowMs = Date.now(),
): ScheduleRunPushOutcome {
  const entries = Object.values(devices).map((device) => stale(device, nowMs));
  if (entries.length === 0) return { outcome: "pending" };
  for (const wanted of PRECEDENCE) {
    const matching = entries.filter((device) => device.outcome === wanted);
    if (matching.length === 0) continue;
    const reason =
      wanted === "delivered" || wanted === "pending"
        ? undefined
        : matching.find((device) => device.reason)?.reason;
    return reason ? { outcome: wanted, reason } : { outcome: wanted };
  }
  return { outcome: "failed" };
}

export function isFinalPushOutcome(outcome: ScheduleRunPushOutcomeKind): boolean {
  return FINAL.has(outcome);
}
