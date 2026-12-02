import { ScheduleGuardError } from "./contracts.js";

/** Written by the scheduler loop on every sweep so the UI can tell it is alive. */
export interface SweeperHeartbeatRecord {
  lastSweepAt: string;
  sweepCount: number;
}

export type SweeperHealth =
  /** Nothing is enabled, so a silent sweeper is not a problem. */
  | { status: "idle" }
  | { status: "healthy"; lastSweepAt: string; ageMs: number }
  /** Schedules are enabled but the loop has not beaten recently (or ever). */
  | { status: "stalled"; lastSweepAt: string | null; ageMs: number | null };

export interface SweeperHeartbeatStore {
  load(): Promise<SweeperHeartbeatRecord | null>;
  save(record: SweeperHeartbeatRecord): Promise<void>;
}

export type BeatResult =
  | { status: "saved"; record: SweeperHeartbeatRecord }
  | { status: "failed"; error: Error };

export function recordSweep(input: {
  previous: SweeperHeartbeatRecord | null;
  now: Date;
}): SweeperHeartbeatRecord {
  return {
    lastSweepAt: input.now.toISOString(),
    sweepCount: (input.previous?.sweepCount ?? 0) + 1,
  };
}

export function assessSweeperHealth(input: {
  record: SweeperHeartbeatRecord | null;
  now: Date;
  enabledScheduleCount: number;
  staleAfterMs: number;
}): SweeperHealth {
  if (input.enabledScheduleCount === 0) return { status: "idle" };
  if (input.record === null) return { status: "stalled", lastSweepAt: null, ageMs: null };
  const ageMs = input.now.getTime() - Date.parse(input.record.lastSweepAt);
  if (!Number.isFinite(ageMs)) {
    throw new ScheduleGuardError(
      "SCHEDULE_GUARD_STATE_INVALID",
      "Stored sweeper heartbeat has an unreadable time",
    );
  }
  if (ageMs > input.staleAfterMs) {
    return { status: "stalled", lastSweepAt: input.record.lastSweepAt, ageMs };
  }
  // A beat slightly in the future (clock step) counts as fresh.
  return { status: "healthy", lastSweepAt: input.record.lastSweepAt, ageMs: Math.max(0, ageMs) };
}

/** Scheduler-side beat. A failed save must not break scheduling, so it is returned, not thrown. */
export async function beatSweeper(input: {
  store: SweeperHeartbeatStore;
  now: Date;
}): Promise<BeatResult> {
  try {
    const record = recordSweep({ previous: await input.store.load(), now: input.now });
    await input.store.save(record);
    return { status: "saved", record };
  } catch (error) {
    return { status: "failed", error: error instanceof Error ? error : new Error(String(error)) };
  }
}
