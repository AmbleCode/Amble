import { ScheduleGuardError } from "./contracts.js";

/** Persist next to the schedule; a successful run or a re-enable resets it. */
export interface FailureStreakState {
  consecutiveFailures: number;
}

export const INITIAL_FAILURE_STREAK: FailureStreakState = { consecutiveFailures: 0 };

export type RunOutcome = "succeeded" | "failed";

export type FatigueDecision =
  /** Run counted; nothing to tell the person. */
  | { action: "none" }
  /** First failure after a success (or ever): emit exactly one notice. */
  | { action: "notify-first-failure" }
  /** Threshold reached: pause the schedule and emit one final notice. */
  | { action: "auto-pause"; consecutiveFailures: number };

export interface FatigueResult {
  state: FailureStreakState;
  decision: FatigueDecision;
}

export function recordRunOutcome(input: {
  state: FailureStreakState;
  outcome: RunOutcome;
  pauseThreshold: number;
}): FatigueResult {
  if (input.outcome === "succeeded") {
    return { state: INITIAL_FAILURE_STREAK, decision: { action: "none" } };
  }
  const consecutiveFailures = input.state.consecutiveFailures + 1;
  const state: FailureStreakState = { consecutiveFailures };
  // At or past the threshold: a pause that failed is retried on the next failure.
  if (consecutiveFailures >= input.pauseThreshold) {
    return { state, decision: { action: "auto-pause", consecutiveFailures } };
  }
  if (consecutiveFailures === 1) return { state, decision: { action: "notify-first-failure" } };
  return { state, decision: { action: "none" } };
}

/** Re-enabling (resume, edit-and-enable) starts a fresh streak. */
export function resetFailureStreak(): FailureStreakState {
  return INITIAL_FAILURE_STREAK;
}

/** Reads a persisted streak; absent state is a fresh streak, malformed state fails loudly. */
export function parseFailureStreakState(value: unknown): FailureStreakState {
  if (value === undefined || value === null) return INITIAL_FAILURE_STREAK;
  if (typeof value === "object") {
    const count = (value as { consecutiveFailures?: unknown }).consecutiveFailures;
    if (typeof count === "number" && Number.isInteger(count) && count >= 0) {
      return { consecutiveFailures: count };
    }
  }
  throw new ScheduleGuardError(
    "SCHEDULE_GUARD_STATE_INVALID",
    "Stored schedule failure state is malformed",
  );
}
