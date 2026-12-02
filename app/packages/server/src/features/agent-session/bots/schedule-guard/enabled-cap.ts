import { ScheduleGuardError } from "./contracts.js";

export interface EnabledCapInput {
  /** Enabled Chords schedules the owner holds now, excluding the one being changed. */
  otherEnabledCount: number;
  limit: number;
}

export type EnabledCapResult =
  | { status: "allowed"; remaining: number }
  | { status: "rejected"; reason: "cap-reached"; limit: number; enabledCount: number };

/**
 * Decides whether one more schedule may be enabled. Callers pass the count without the
 * schedule being created, resumed or re-enabled, so editing an enabled schedule is never
 * blocked by its own slot.
 */
export function evaluateEnabledCap(input: EnabledCapInput): EnabledCapResult {
  if (input.otherEnabledCount >= input.limit) {
    return {
      status: "rejected",
      reason: "cap-reached",
      limit: input.limit,
      enabledCount: input.otherEnabledCount,
    };
  }
  return { status: "allowed", remaining: input.limit - input.otherEnabledCount - 1 };
}

export function assertEnabledCapAllowed(input: EnabledCapInput): void {
  const result = evaluateEnabledCap(input);
  if (result.status === "rejected") {
    throw new ScheduleGuardError(
      "SCHEDULE_GUARD_ENABLED_CAP_REACHED",
      `This owner already has ${result.enabledCount} enabled Bots schedules (limit ${result.limit}). Pause or delete one first.`,
      { limit: result.limit, enabledCount: result.enabledCount },
    );
  }
}

/** Counts an owner's enabled schedules; membership and ownership come from the caller. */
export function countEnabledSchedules<T extends { id: string; status: string }>(input: {
  schedules: readonly T[];
  excludeScheduleId?: string;
  isOwnedChordsSchedule(schedule: T): boolean;
}): number {
  let count = 0;
  for (const schedule of input.schedules) {
    if (schedule.id === input.excludeScheduleId) continue;
    if (schedule.status !== "active") continue;
    if (input.isOwnedChordsSchedule(schedule)) count += 1;
  }
  return count;
}
