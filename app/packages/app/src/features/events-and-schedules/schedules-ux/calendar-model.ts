import { computeScheduleOccurrences, type OccurrenceSchedule } from "./occurrences";

/** What the calendar needs from a schedule: the cadence data plus an identity. */
export type CalendarSchedule = OccurrenceSchedule & { serverId: string; id: string };

export interface CalendarEntry<S extends CalendarSchedule = CalendarSchedule> {
  /** Stable key: `${serverId}:${id}:${at}`. */
  key: string;
  schedule: S;
  /** Fire instant, epoch ms. */
  at: number;
}

export interface CalendarDay<S extends CalendarSchedule = CalendarSchedule> {
  /** `YYYY-MM-DD` in the display time zone. */
  key: string;
  year: number;
  /** 0-11. */
  month: number;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  entries: CalendarEntry<S>[];
}

export interface MonthGrid<S extends CalendarSchedule = CalendarSchedule> {
  year: number;
  month: number;
  weeks: CalendarDay<S>[][];
  /** True when a schedule was cut short, so counts may be low. */
  truncated: boolean;
}

export interface BuildMonthGridInput<S extends CalendarSchedule> {
  year: number;
  /** 0-11. */
  month: number;
  weekStartsOn: 0 | 1;
  /** Zone the days are drawn in (the device zone in the app). */
  timeZone: string;
  schedules: readonly S[];
  now: number;
  /** Per-schedule cap on listed fires. */
  limit?: number;
}

const DAY_MS = 86_400_000;
const PER_SCHEDULE_LIMIT = 600;

const dayKeyFormatters = new Map<string, Intl.DateTimeFormat>();

/** `YYYY-MM-DD` of an instant as seen in `timeZone`. */
export function dayKeyInZone(ms: number, timeZone: string): string {
  let formatter = dayKeyFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    dayKeyFormatters.set(timeZone, formatter);
  }
  const values: Record<string, string> = {};
  for (const part of formatter.formatToParts(new Date(ms))) {
    if (part.type !== "literal") values[part.type] = part.value;
  }
  return `${values.year}-${values.month}-${values.day}`;
}

function pad(value: number, size = 2): string {
  return String(value).padStart(size, "0");
}

function keyOf(date: Date): string {
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function shiftMonth(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const index = year * 12 + month + delta;
  return { year: Math.floor(index / 12), month: ((index % 12) + 12) % 12 };
}

/**
 * A Sunday- or Monday-first month grid whose days carry the upcoming fires of every active schedule.
 * Fires are computed in each schedule's own cadence time zone and then placed on the day they fall
 * on in the display zone, so a Tokyo 09:00 task lands on the right local day.
 */
export function buildMonthGrid<S extends CalendarSchedule>(
  input: BuildMonthGridInput<S>,
): MonthGrid<S> {
  const { year, month, weekStartsOn, timeZone, schedules, now } = input;
  const limit = input.limit ?? PER_SCHEDULE_LIMIT;

  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() - weekStartsOn + 7) % 7;
  const gridStart = Date.UTC(year, month, 1 - lead);
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const weekCount = Math.ceil((lead + daysInMonth) / 7);

  const todayKey = dayKeyInZone(now, timeZone);
  const days = new Map<string, CalendarDay<S>>();
  const weeks: CalendarDay<S>[][] = [];
  for (let week = 0; week < weekCount; week += 1) {
    const row: CalendarDay<S>[] = [];
    for (let column = 0; column < 7; column += 1) {
      const date = new Date(gridStart + (week * 7 + column) * DAY_MS);
      const key = keyOf(date);
      const day: CalendarDay<S> = {
        key,
        year: date.getUTCFullYear(),
        month: date.getUTCMonth(),
        day: date.getUTCDate(),
        inMonth: date.getUTCMonth() === month,
        isToday: key === todayKey,
        entries: [],
      };
      days.set(key, day);
      row.push(day);
    }
    weeks.push(row);
  }

  // A zone can sit up to 14 hours either side of UTC; pad a day and let the day map filter.
  const range = {
    from: gridStart - DAY_MS,
    to: gridStart + weekCount * 7 * DAY_MS + DAY_MS,
  };
  let truncated = false;
  for (const schedule of schedules) {
    const result = computeScheduleOccurrences(schedule, range, { now, limit });
    truncated ||= result.truncated;
    for (const at of result.times) {
      days.get(dayKeyInZone(at, timeZone))?.entries.push({
        key: `${schedule.serverId}:${schedule.id}:${at}`,
        schedule,
        at,
      });
    }
  }
  for (const day of days.values()) day.entries.sort((a, b) => a.at - b.at);
  return { year, month, weeks, truncated };
}

/** The days of the visible month that have at least one fire, for the compact agenda. */
export function agendaDays<S extends CalendarSchedule>(grid: MonthGrid<S>): CalendarDay<S>[] {
  return grid.weeks.flat().filter((day) => day.inMonth && day.entries.length > 0);
}
