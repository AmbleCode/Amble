import { parseCronExpression } from "@getpaseo/protocol/schedule/cron-expression";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";

/**
 * Pure client-side projection of a schedule's upcoming fires. It mirrors the daemon's
 * `computeNextRunAt` (packages/server/src/server/schedule/cron.ts), which scans real UTC minutes and
 * reads the wall clock in the cadence's time zone:
 *
 * - A cron with no time zone is evaluated in UTC.
 * - A wall time skipped by a spring-forward transition never fires.
 * - A wall time repeated by a fall-back transition fires twice, once per occurrence.
 * - Day-of-month and day-of-week are OR-ed unless one of them is a wildcard.
 *
 * Nothing here needs a protocol change: it only reads the schedule summary the app already holds.
 */

export type OccurrenceSchedule = Pick<
  ScheduleSummary,
  "cadence" | "status" | "nextRunAt" | "expiresAt"
>;

export interface OccurrenceRange {
  /** Inclusive start, epoch ms. */
  from: number;
  /** Exclusive end, epoch ms. */
  to: number;
}

export interface OccurrenceOptions {
  /** Fires before `now` are never upcoming. */
  now: number;
  /** Maximum fires returned per schedule (default 1000). */
  limit?: number;
}

export interface OccurrenceResult {
  /** Fire instants in ascending order, epoch ms. */
  times: number[];
  /** True when `limit` cut the list short, so counts are a lower bound. */
  truncated: boolean;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
export const DEFAULT_OCCURRENCE_LIMIT = 1000;

const EMPTY: OccurrenceResult = { times: [], truncated: false };

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function zonedFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    zonedFormatter(timeZone).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock offset from UTC, in minutes, of `timeZone` at the instant `ms`. */
export function zoneOffsetMinutes(ms: number, timeZone: string | undefined): number {
  if (timeZone === undefined) return 0;
  const values: Record<string, number> = {};
  for (const part of zonedFormatter(timeZone).formatToParts(new Date(ms))) {
    if (part.type !== "literal") values[part.type] = Number.parseInt(part.value, 10);
  }
  const wall = Date.UTC(
    values.year,
    values.month - 1,
    values.day,
    values.hour,
    values.minute,
    0,
    0,
  );
  return Math.round((wall - Math.floor(ms / MINUTE_MS) * MINUTE_MS) / MINUTE_MS);
}

interface OffsetSegment {
  start: number;
  end: number;
  offset: number;
}

/** Splits [from, to) into spans of constant UTC offset, finding each transition to the minute. */
function offsetSegments(from: number, to: number, timeZone: string | undefined): OffsetSegment[] {
  if (timeZone === undefined) return [{ start: from, end: to, offset: 0 }];
  const segments: OffsetSegment[] = [];
  let segmentStart = from;
  let segmentOffset = zoneOffsetMinutes(from, timeZone);
  let cursor = from;
  while (cursor < to) {
    const next = Math.min(cursor + HOUR_MS, to);
    const nextOffset = zoneOffsetMinutes(next, timeZone);
    if (next < to && nextOffset !== segmentOffset) {
      // Transitions land on whole minutes, so search minute-aligned instants.
      let low = Math.floor(cursor / MINUTE_MS) * MINUTE_MS;
      let high = next;
      while (high - low > MINUTE_MS) {
        const mid = low + Math.max(1, Math.floor((high - low) / 2 / MINUTE_MS)) * MINUTE_MS;
        if (zoneOffsetMinutes(mid, timeZone) === segmentOffset) low = mid;
        else high = mid;
      }
      const transition = Math.max(low + MINUTE_MS, segmentStart);
      segments.push({ start: segmentStart, end: transition, offset: segmentOffset });
      segmentStart = transition;
      segmentOffset = nextOffset;
    }
    cursor = next;
  }
  segments.push({ start: segmentStart, end: to, offset: segmentOffset });
  return segments;
}

function matchingValues(matches: (value: number) => boolean, max: number, min = 0): number[] {
  const values: number[] = [];
  for (let value = min; value <= max; value += 1) {
    if (matches(value)) values.push(value);
  }
  return values;
}

function cronOccurrences(
  expression: string,
  timeZone: string | undefined,
  range: OccurrenceRange,
  limit: number,
): OccurrenceResult {
  let cron;
  try {
    cron = parseCronExpression(expression);
  } catch {
    return EMPTY;
  }
  if (timeZone !== undefined && !isValidTimeZone(timeZone)) return EMPTY;

  const minutes = matchingValues(cron.minute.matches, 59);
  const hours = matchingValues(cron.hour.matches, 23);
  const hasWildcardDay = cron.dayOfMonth.isWildcard || cron.dayOfWeek.isWildcard;
  const times: number[] = [];

  for (const segment of offsetSegments(range.from, range.to, timeZone)) {
    const shift = segment.offset * MINUTE_MS;
    const firstDay = Math.floor((segment.start + shift) / DAY_MS);
    const lastDay = Math.floor((segment.end + shift - 1) / DAY_MS);
    for (let day = firstDay; day <= lastDay; day += 1) {
      const date = new Date(day * DAY_MS);
      if (!cron.month.matches(date.getUTCMonth() + 1)) continue;
      const domMatches = cron.dayOfMonth.matches(date.getUTCDate());
      const dowMatches = cron.dayOfWeek.matches(date.getUTCDay());
      if (!(hasWildcardDay ? domMatches && dowMatches : domMatches || dowMatches)) continue;
      for (const instant of dayInstants(day * DAY_MS - shift, hours, minutes)) {
        if (instant < segment.start || instant >= segment.end) continue;
        if (times.length >= limit) return { times, truncated: true };
        times.push(instant);
      }
    }
  }
  return { times, truncated: false };
}

/** Ascending instants of every `hours` x `minutes` wall time on the day starting at `dayStart`. */
function dayInstants(dayStart: number, hours: number[], minutes: number[]): number[] {
  const instants: number[] = [];
  for (const hour of hours) {
    for (const minute of minutes) {
      instants.push(dayStart + hour * HOUR_MS + minute * MINUTE_MS);
    }
  }
  return instants;
}

function everyOccurrences(
  schedule: OccurrenceSchedule,
  everyMs: number,
  range: OccurrenceRange,
  limit: number,
): OccurrenceResult {
  // Rolling interval: the daemon only stores the next fire, every later one is +everyMs.
  const anchor = schedule.nextRunAt ? Date.parse(schedule.nextRunAt) : Number.NaN;
  if (!Number.isFinite(anchor) || everyMs <= 0) return EMPTY;
  let first = anchor;
  if (first < range.from) {
    first += Math.ceil((range.from - first) / everyMs) * everyMs;
  }
  const times: number[] = [];
  for (let at = first; at < range.to; at += everyMs) {
    if (times.length >= limit) return { times, truncated: true };
    times.push(at);
  }
  return { times, truncated: false };
}

/**
 * Upcoming fires of one schedule inside `range`. Paused and finished schedules have none, a
 * one-shot has at most its single pending time, and nothing at or after `expiresAt` is listed.
 */
export function computeScheduleOccurrences(
  schedule: OccurrenceSchedule,
  range: OccurrenceRange,
  options: OccurrenceOptions,
): OccurrenceResult {
  if (schedule.status !== "active") return EMPTY;
  const limit = options.limit ?? DEFAULT_OCCURRENCE_LIMIT;
  let to = range.to;
  if (schedule.expiresAt) {
    const expires = Date.parse(schedule.expiresAt);
    if (Number.isFinite(expires)) {
      if (expires <= options.now) return EMPTY;
      to = Math.min(to, expires);
    }
  }
  const bounded: OccurrenceRange = { from: Math.max(range.from, options.now), to };
  if (bounded.from >= bounded.to) return EMPTY;

  const { cadence } = schedule;
  if (cadence.type === "at" || cadence.type === "atReset") {
    // A one-shot keeps a pending time only until it has fired.
    const at = Date.parse(schedule.nextRunAt ?? "");
    if (!Number.isFinite(at) || at < bounded.from || at >= bounded.to) return EMPTY;
    return { times: [at], truncated: false };
  }
  if (cadence.type === "every") return everyOccurrences(schedule, cadence.everyMs, bounded, limit);
  return cronOccurrences(cadence.expression, cadence.timezone, bounded, limit);
}
