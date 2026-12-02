import type { GuardCadence } from "./contracts.js";

export type MissedWindowResult =
  | { status: "on-time" }
  /** The window passed (host asleep, paused, stopped). Do not run it; advance silently. */
  | { status: "skipped"; missedBy: number; nextRunAt: Date | null };

/**
 * A due run starts only within `toleranceMs` of its due time. Older windows are dropped
 * and the cursor moves to the first cadence slot after `now`; no notice, no replay, and
 * no catch-up burst. A missed one-shot has no successor.
 */
export function resolveMissedWindow(input: {
  dueAt: Date;
  now: Date;
  toleranceMs: number;
  cadence: GuardCadence;
  computeNextRunAt(cadence: GuardCadence, after: Date): Date;
}): MissedWindowResult {
  const missedBy = input.now.getTime() - input.dueAt.getTime();
  if (missedBy <= input.toleranceMs) return { status: "on-time" };
  if (input.cadence.type === "at") return { status: "skipped", missedBy, nextRunAt: null };
  return {
    status: "skipped",
    missedBy,
    nextRunAt: input.computeNextRunAt(input.cadence, input.now),
  };
}
