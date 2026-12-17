/**
 * Adapted from Trigger.dev v3:
 * apps/webapp/app/components/schedules/scheduleTime.ts and
 * apps/webapp/app/v3/scheduleUpcoming.server.ts (clock-change detection).
 * Source: https://github.com/triggerdotdev/trigger.dev (commit 33ff850594f2)
 * Licensed under the Apache License, Version 2.0. See
 * legal/licenses/trigger-dev-33ff850-Apache-2.0.txt.
 *
 * Amble changes: the formatter works from a supplied clock change, and the change is found with
 * Amble's own schedule rules: a wall time skipped by a spring-forward transition is skipped, and
 * a wall time repeated by a fall-back transition runs twice.
 */
import {
  parseCronExpression,
  type ParsedCronExpression,
} from "@getpaseo/protocol/schedule/cron-expression";
import { computeScheduleOccurrences } from "./occurrences";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const offsetFormatters = new Map<string, Intl.DateTimeFormat>();

function offsetFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = offsetFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      hour: "numeric",
      minute: "numeric",
      timeZoneName: "longOffset",
    });
    offsetFormatters.set(timeZone, formatter);
  }
  return formatter;
}

/** The timezone's offset from UTC in minutes at `date`. */
export function offsetMinutesAt(date: Date, timeZone: string): number {
  const name =
    offsetFormatter(timeZone)
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value ?? "";
  if (name === "GMT" || name === "UTC") return 0;
  const match = name.match(/([+-])(\d{2}):(\d{2})/);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === "-" ? -minutes : minutes;
}

/** Milliseconds since the epoch of the wall clock in `timeZone` at `date`. */
function wallMs(date: Date, timeZone: string): number {
  return date.getTime() + offsetMinutesAt(date, timeZone) * MINUTE_MS;
}

function formatInZone(date: Date, timeZone: string, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, ...opts }).format(date);
}

/** "4:00 PM", or "4:04:12 PM" with `seconds` when the time has them. */
export function formatScheduleTime(date: Date, timeZone: string, seconds = false): string {
  return formatInZone(date, timeZone, {
    hour: "numeric",
    minute: "2-digit",
    second: seconds && date.getTime() % MINUTE_MS !== 0 ? "2-digit" : undefined,
  });
}

/** A wall-clock "02:30" as "2:30 AM". */
export function formatClock(label: string): string {
  return formatInZone(new Date(`2000-01-01T${label}:00Z`), "UTC", {
    hour: "numeric",
    minute: "2-digit",
  });
}

/** "2:00 AM becomes 3:00 AM": the wall clock either side of a daylight saving change. */
export function clockChangeLabel(at: Date, deltaMinutes: number, timeZone: string): string {
  const after = wallMs(at, timeZone);
  const label = (wall: number) => formatClock(new Date(wall).toISOString().slice(11, 16));
  return `${label(after - deltaMinutes * MINUTE_MS)} becomes ${label(after)}`;
}

export interface ScheduleClockChange {
  /** The instant the clocks change. */
  at: Date;
  /** Minutes the zone's offset from UTC gains (positive) or loses (negative). */
  deltaMinutes: number;
  /** Wall-clock times ("HH:MM") a cron matches in a skipped hour; they never fire. */
  skipped: string[];
  /** A skipped wall time a run stands in for, when a schedule moves runs instead of skipping. */
  moved: Array<{ cronTime: string; at: Date }>;
  /** Wall-clock times a cron matches in a repeated hour; they fire twice. */
  repeated: string[];
  /** Repeated wall times that fire once, when a schedule runs the second occurrence only. */
  once: string[];
}

/** What a daylight saving change does to a schedule's runs, in a few words. */
export function clockChangeEffect(
  change: Pick<ScheduleClockChange, "deltaMinutes" | "skipped" | "moved" | "repeated" | "once">,
  timeZone: string,
): string {
  const list = (labels: string[]) =>
    labels.length > 3
      ? `${formatClock(labels[0]!)} to ${formatClock(labels[labels.length - 1]!)}`
      : labels.map(formatClock).join(", ");
  const parts: string[] = [];
  for (const moved of change.moved) {
    parts.push(
      `${formatClock(moved.cronTime)} doesn't exist, runs at ${formatScheduleTime(new Date(moved.at), timeZone)}`,
    );
  }
  if (change.skipped.length) {
    parts.push(
      `${list(change.skipped)} ${change.skipped.length === 1 ? "doesn't exist and is" : "don't exist and are"} skipped`,
    );
  }
  if (change.repeated.length) parts.push(`${list(change.repeated)} happen twice and run twice`);
  if (change.once.length) {
    parts.push(
      `${list(change.once)} ${change.once.length === 1 ? "happens" : "happen"} twice, runs once`,
    );
  }
  return parts.join("; ");
}

interface OffsetChange {
  at: number;
  before: number;
  after: number;
}

/** The instants the zone's offset from UTC changes in [from, to), found to the minute. */
export function findOffsetChanges(timeZone: string, from: Date, to: Date): OffsetChange[] {
  const changes: OffsetChange[] = [];
  let previous = offsetMinutesAt(from, timeZone);
  let cursor = from.getTime();
  const end = to.getTime();
  while (cursor < end) {
    const probe = Math.min(cursor + DAY_MS, end);
    const offset = offsetMinutesAt(new Date(probe), timeZone);
    if (offset === previous) {
      cursor = probe;
      continue;
    }
    let low = probe - DAY_MS;
    let high = probe;
    while (high - low > MINUTE_MS) {
      const mid = Math.floor((low + high) / 2);
      if (offsetMinutesAt(new Date(mid), timeZone) === previous) low = mid;
      else high = mid;
    }
    // The change happens on a minute boundary, the first one after `low`.
    changes.push({
      at: Math.ceil((low + 1) / MINUTE_MS) * MINUTE_MS,
      before: previous,
      after: offset,
    });
    previous = offset;
    cursor = probe;
  }
  return changes;
}

function cronMatchesWall(cron: ParsedCronExpression, wall: number): boolean {
  const date = new Date(wall);
  if (
    !cron.month.matches(date.getUTCMonth() + 1) ||
    !cron.hour.matches(date.getUTCHours()) ||
    !cron.minute.matches(date.getUTCMinutes())
  )
    return false;
  const dayOfMonth = cron.dayOfMonth.matches(date.getUTCDate());
  const dayOfWeek = cron.dayOfWeek.matches(date.getUTCDay());
  return cron.dayOfMonth.isWildcard || cron.dayOfWeek.isWildcard
    ? dayOfMonth && dayOfWeek
    : dayOfMonth || dayOfWeek;
}

const wallLabel = (wall: number): string => new Date(wall).toISOString().slice(11, 16);

/** Wall-clock times ("HH:MM") the cron matches in [start, end), worked out on the wall clock. */
function cronWallTimes(cron: ParsedCronExpression, start: number, end: number): string[] {
  const times: string[] = [];
  const first = Math.ceil(start / MINUTE_MS) * MINUTE_MS;
  for (let wall = first; wall < end; wall += MINUTE_MS) {
    if (cronMatchesWall(cron, wall)) times.push(wallLabel(wall));
  }
  return times;
}

/**
 * The clock changes in [from, to) and what each does to a cron's runs, under Amble's rules.
 * An unparsable expression or zone has no changes.
 */
export function clockChangesForCron(
  expression: string,
  timeZone: string | undefined,
  from: Date,
  to: Date,
): ScheduleClockChange[] {
  if (!timeZone) return [];
  let cron: ParsedCronExpression;
  try {
    cron = parseCronExpression(expression);
    offsetMinutesAt(from, timeZone);
  } catch {
    return [];
  }
  return findOffsetChanges(timeZone, from, to).map((change) => {
    const deltaMinutes = change.after - change.before;
    const described: ScheduleClockChange = {
      at: new Date(change.at),
      deltaMinutes,
      skipped: [],
      moved: [],
      repeated: [],
      once: [],
    };
    if (deltaMinutes > 0) {
      // Clocks jump from `gapStart` to `gapStart + delta`: cron times in between don't exist.
      const gapStart = change.at + change.before * MINUTE_MS;
      described.skipped = cronWallTimes(cron, gapStart, gapStart + deltaMinutes * MINUTE_MS);
    } else if (deltaMinutes < 0) {
      // Clocks go back over [repeatStart, repeatStart + |delta|): those wall times happen twice.
      const repeatStart = change.at + change.after * MINUTE_MS;
      described.repeated = cronWallTimes(cron, repeatStart, repeatStart - deltaMinutes * MINUTE_MS);
    }
    return described;
  });
}

/** The next clock change that affects the cron's runs, or null within [from, to). */
export function nextClockChangeForCron(
  expression: string,
  timeZone: string | undefined,
  from: Date,
  to: Date,
): ScheduleClockChange | null {
  return (
    clockChangesForCron(expression, timeZone, from, to).find(
      (change) =>
        change.skipped.length + change.moved.length + change.repeated.length + change.once.length >
        0,
    ) ?? null
  );
}

/** A small preview of the next runs and a clock change, for a schedule's cadence controls. */
export function scheduleClockPreview(input: {
  expression: string;
  timeZone: string | undefined;
  now: Date;
  /** How far ahead to look for a clock change (days, default 370). */
  changeHorizonDays?: number;
}): { next: string[]; clockChange: string | null; clockChangeAt: Date | null } {
  const { expression, timeZone, now } = input;
  const zone = timeZone ?? "UTC";
  const horizon = new Date(now.getTime() + (input.changeHorizonDays ?? 370) * DAY_MS);
  const change = nextClockChangeForCron(expression, timeZone, now, horizon);
  const occurrences = computeScheduleOccurrences(
    {
      status: "active",
      nextRunAt: null,
      expiresAt: null,
      cadence: { type: "cron", expression, ...(timeZone ? { timezone: timeZone } : {}) },
    },
    { from: now.getTime(), to: now.getTime() + 7 * DAY_MS },
    { now: now.getTime(), limit: 3 },
  );
  return {
    next: occurrences.times.slice(0, 3).map((at) => formatScheduleTime(new Date(at), zone)),
    clockChange: change ? clockChangeEffect(change, zone) : null,
    clockChangeAt: change ? change.at : null,
  };
}
