import { MINUTE_MS, ScheduleGuardError, type GuardCadence } from "./contracts.js";

interface CronFieldMatcher {
  matches(value: number): boolean;
}

export interface ParsedCron {
  minute: CronFieldMatcher;
  hour: CronFieldMatcher;
  dayOfMonth: CronFieldMatcher;
  month: CronFieldMatcher;
  dayOfWeek: CronFieldMatcher;
}

export interface CadenceFloorPorts {
  /** Throws on an invalid expression (the existing cron parser). */
  parseCron(expression: string): ParsedCron;
  /** The scheduler's own next-run computation, so DST behavior is never re-implemented. */
  computeNextRunAt(cadence: GuardCadence, after: Date): Date;
  utcOffsetMinutes(timeZone: string, at: Date): number;
}

export type CadenceFloorResult =
  | {
      status: "allowed";
      /** Shortest gap between two runs; null when the cadence runs at most once. */
      minGapMs: number | null;
    }
  | { status: "rejected"; reason: "below-floor"; minGapMs: number; floorMs: number }
  | { status: "unanalyzable"; reason: string };

const MINUTES_PER_DAY = 1440;
const DAY_MS = MINUTES_PER_DAY * MINUTE_MS;
const DST_HORIZON_DAYS = 400;
const DST_WINDOW_PAD_MS = 3 * 60 * MINUTE_MS;
const DST_MAX_RUNS_PER_WINDOW = 2000;

/** Days per month in a leap year, so Feb 29 stays reachable. */
const LEAP_MONTH_LENGTHS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function collectMatches(matcher: CronFieldMatcher, min: number, max: number): number[] {
  const values: number[] = [];
  for (let value = min; value <= max; value += 1) {
    if (matcher.matches(value)) values.push(value);
  }
  return values;
}

function dayMatches(
  cron: ParsedCron,
  input: { month: number; day: number; weekday: number },
): boolean {
  return (
    cron.month.matches(input.month) &&
    cron.dayOfMonth.matches(input.day) &&
    cron.dayOfWeek.matches(input.weekday)
  );
}

/** True when some pair of consecutive calendar days can both match (any year's weekday alignment). */
function consecutiveDaysCanMatch(cron: ParsedCron): boolean {
  for (let monthIndex = 0; monthIndex < 12; monthIndex += 1) {
    for (let day = 1; day <= LEAP_MONTH_LENGTHS[monthIndex]; day += 1) {
      const rollsMonth = day === LEAP_MONTH_LENGTHS[monthIndex];
      const nextMonth = rollsMonth ? (monthIndex + 1) % 12 : monthIndex;
      const nextDay = rollsMonth ? 1 : day + 1;
      for (let weekday = 0; weekday < 7; weekday += 1) {
        if (
          dayMatches(cron, { month: monthIndex + 1, day, weekday }) &&
          dayMatches(cron, { month: nextMonth + 1, day: nextDay, weekday: (weekday + 1) % 7 })
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

/** Shortest gap between runs on the wall clock, before any DST shift. */
function wallClockMinGapMs(cron: ParsedCron): number | null {
  const minutes = collectMatches(cron.minute, 0, 59);
  const hours = collectMatches(cron.hour, 0, 23);
  const slots: number[] = [];
  for (const hour of hours) {
    for (const minute of minutes) slots.push(hour * 60 + minute);
  }
  if (slots.length === 0) return null;
  let minGapMinutes = Number.POSITIVE_INFINITY;
  for (let index = 1; index < slots.length; index += 1) {
    minGapMinutes = Math.min(minGapMinutes, slots[index] - slots[index - 1]);
  }
  if (consecutiveDaysCanMatch(cron)) {
    minGapMinutes = Math.min(minGapMinutes, MINUTES_PER_DAY - slots[slots.length - 1] + slots[0]);
  }
  return Number.isFinite(minGapMinutes) ? minGapMinutes * MINUTE_MS : null;
}

/** Fall-back repeats a wall hour, which can squeeze two runs closer than the wall clock shows. */
function dstMinGapMs(input: {
  cadence: Extract<GuardCadence, { type: "cron" }>;
  timeZone: string;
  now: Date;
  ports: CadenceFloorPorts;
}): number | null {
  const { ports, timeZone } = input;
  let min: number | null = null;
  let previousSample = input.now;
  let previousOffset = ports.utcOffsetMinutes(timeZone, previousSample);
  for (let day = 1; day <= DST_HORIZON_DAYS; day += 1) {
    const sample = new Date(input.now.getTime() + day * DAY_MS);
    const offset = ports.utcOffsetMinutes(timeZone, sample);
    if (offset !== previousOffset) {
      const end = sample.getTime() + DST_WINDOW_PAD_MS;
      let cursor = new Date(previousSample.getTime() - DST_WINDOW_PAD_MS);
      let lastRun: Date | null = null;
      for (let runs = 0; runs < DST_MAX_RUNS_PER_WINDOW; runs += 1) {
        const run = ports.computeNextRunAt(input.cadence, cursor);
        if (run.getTime() > end) break;
        if (lastRun !== null) {
          const gap = run.getTime() - lastRun.getTime();
          min = min === null ? gap : Math.min(min, gap);
        }
        lastRun = run;
        cursor = run;
      }
    }
    previousSample = sample;
    previousOffset = offset;
  }
  return min;
}

function combineGaps(first: number | null, second: number | null): number | null {
  if (first === null) return second;
  if (second === null) return first;
  return Math.min(first, second);
}

/**
 * Applies the minimum-interval floor to any cadence. Custom cron is checked for its
 * effective minimum gap (field combinations plus midnight wrap plus DST fold). Never
 * rounds a cadence up: an unsupported cadence is rejected, not rewritten.
 */
export function evaluateCadenceFloor(input: {
  cadence: GuardCadence;
  floorMs: number;
  now: Date;
  ports: CadenceFloorPorts;
}): CadenceFloorResult {
  const { cadence, floorMs } = input;
  if (cadence.type === "at" || cadence.type === "atReset")
    return { status: "allowed", minGapMs: null };
  if (cadence.type === "every") {
    return cadence.everyMs < floorMs
      ? { status: "rejected", reason: "below-floor", minGapMs: cadence.everyMs, floorMs }
      : { status: "allowed", minGapMs: cadence.everyMs };
  }

  let minGapMs: number | null;
  try {
    const cron = input.ports.parseCron(cadence.expression);
    minGapMs = wallClockMinGapMs(cron);
    if (cadence.timezone !== undefined) {
      minGapMs = combineGaps(
        minGapMs,
        dstMinGapMs({ cadence, timeZone: cadence.timezone, now: input.now, ports: input.ports }),
      );
    }
  } catch (error) {
    return {
      status: "unanalyzable",
      reason: error instanceof Error ? error.message : "Invalid cron cadence",
    };
  }
  if (minGapMs !== null && minGapMs < floorMs) {
    return { status: "rejected", reason: "below-floor", minGapMs, floorMs };
  }
  return { status: "allowed", minGapMs };
}

export function assertCadenceAllowed(input: Parameters<typeof evaluateCadenceFloor>[0]): void {
  const result = evaluateCadenceFloor(input);
  if (result.status === "rejected") {
    const minutes = Math.ceil(result.floorMs / MINUTE_MS);
    throw new ScheduleGuardError(
      "SCHEDULE_GUARD_CADENCE_BELOW_FLOOR",
      `Bots schedules must run at most once every ${minutes} minutes; this cadence can run every ${Math.floor(result.minGapMs / MINUTE_MS)} minutes.`,
      { minGapMs: result.minGapMs, floorMs: result.floorMs },
    );
  }
  if (result.status === "unanalyzable") {
    throw new ScheduleGuardError("SCHEDULE_GUARD_CADENCE_UNANALYZABLE", result.reason);
  }
}
