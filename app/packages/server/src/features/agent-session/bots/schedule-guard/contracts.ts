import type { ScheduleCadence } from "@getpaseo/protocol/schedule/types";

export const MINUTE_MS = 60_000;

export interface ScheduleGuardConfig {
  /** Shortest allowed gap between two runs of one Chords schedule. */
  minIntervalMs: number;
  /** Most enabled (active) Chords schedules one owner may hold. */
  maxEnabledPerOwner: number;
  /** Consecutive failures that auto-pause a schedule. */
  failurePauseThreshold: number;
  /** A due run later than this past its due time is skipped, not replayed. */
  missedWindowToleranceMs: number;
  /** The sweeper counts as stalled when its last beat is older than this. */
  sweeperStaleAfterMs: number;
}

export const DEFAULT_SCHEDULE_GUARD_CONFIG: ScheduleGuardConfig = {
  minIntervalMs: 15 * MINUTE_MS,
  maxEnabledPerOwner: 20,
  failurePauseThreshold: 10,
  missedWindowToleranceMs: 5 * MINUTE_MS,
  sweeperStaleAfterMs: 3 * MINUTE_MS,
};

export type ScheduleGuardErrorCode =
  | "SCHEDULE_GUARD_CONFIG_INVALID"
  | "SCHEDULE_GUARD_CADENCE_BELOW_FLOOR"
  | "SCHEDULE_GUARD_CADENCE_UNANALYZABLE"
  | "SCHEDULE_GUARD_ENABLED_CAP_REACHED"
  | "SCHEDULE_GUARD_STATE_INVALID";

export class ScheduleGuardError extends Error {
  constructor(
    public readonly code: ScheduleGuardErrorCode,
    message: string,
    public readonly details: Readonly<Record<string, number | string>> = {},
  ) {
    super(message);
    this.name = "ScheduleGuardError";
  }
}

/**
 * Amble also stores one-shot `at` schedules. The protocol cadence has no `at` member yet,
 * so the guard carries it locally; it collapses to `ScheduleCadence` once the schedule
 * contract gains it.
 */
export type GuardCadence = ScheduleCadence | { type: "at"; at: string };
