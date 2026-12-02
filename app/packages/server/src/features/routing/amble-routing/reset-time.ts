/**
 * Calendar and clock reset times in provider limit text, for example "resets 9pm
 * (America/Chicago)", "resets Dec 1, 9pm" or "try again at 9:00 PM". Relative durations are
 * read by `limit-info.ts`. Nothing here guesses: an unknown zone or impossible date is dropped.
 */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const DAY_MS = 86_400_000;
/** A dated reset this far in the past is next year's date written without a year. */
const YEAR_WRAP_MS = 180 * DAY_MS;

const LEAD = String.raw`(?:resets?(?:\s+on)?|try\s+again|available\s+again)(?:\s*at\b)?\s*`;
const DATE = String.raw`(?:(?<month>jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(?<day>\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(?<year>\d{4}))?(?:\s*,\s*|\s+at\s+|\s+))?`;
const TIME = String.raw`(?:(?<hour12>\d{1,2})(?::(?<minute12>\d{2}))?\s*(?<meridiem>[ap])\.?m\b\.?|(?<hour24>[01]?\d|2[0-3]):(?<minute24>[0-5]\d)(?!\d))`;
const ZONE = String.raw`(?:\s*\((?<zone>UTC|GMT|[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+)+)\))?`;

const CLOCK_RESET = new RegExp(`${LEAD}${DATE}${TIME}${ZONE}`, "i");

interface WallTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function wallParts(at: number, timeZone: string): WallTime & { second: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(at));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

function offsetMs(at: number, timeZone: string): number {
  const wall = wallParts(at, timeZone);
  return (
    Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second) -
    Math.floor(at / 1000) * 1000
  );
}

/**
 * The instant a wall-clock time names in a zone. A time a clock change repeats or skips resolves
 * to the later instant, so a continuation is never early.
 */
function wallTimeToEpoch(wall: WallTime, timeZone: string): number {
  const target = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
  const candidates = [target - DAY_MS, target + DAY_MS].map(
    (probe) => target - offsetMs(probe, timeZone),
  );
  const exact = candidates.filter((at) => at + offsetMs(at, timeZone) === target);
  return Math.max(...(exact.length ? exact : candidates));
}

function realDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function clockOf(
  groups: Record<string, string | undefined>,
): { hour: number; minute: number } | null {
  if (groups.hour24 !== undefined)
    return { hour: Number(groups.hour24), minute: Number(groups.minute24) };
  const hour12 = Number(groups.hour12);
  const minute = Number(groups.minute12 ?? 0);
  if (hour12 < 1 || hour12 > 12 || minute > 59) return null;
  return { hour: (hour12 % 12) + (groups.meridiem?.toLowerCase() === "p" ? 12 : 0), minute };
}

/**
 * The next instant named by a clock or calendar reset phrase, as epoch milliseconds.
 * `timeZone` applies when the text names no zone of its own.
 */
export function parseClockReset(
  message: string,
  now: number,
  timeZone: string,
): number | undefined {
  const groups = CLOCK_RESET.exec(message)?.groups;
  if (!groups) return undefined;
  const clock = clockOf(groups);
  if (!clock) return undefined;
  const zone = groups.zone ?? timeZone;
  try {
    const today = wallParts(now, zone);
    if (groups.month === undefined) {
      const at = wallTimeToEpoch({ ...today, ...clock }, zone);
      if (at > now) return at;
      const next = new Date(Date.UTC(today.year, today.month - 1, today.day + 1));
      return wallTimeToEpoch(
        {
          year: next.getUTCFullYear(),
          month: next.getUTCMonth() + 1,
          day: next.getUTCDate(),
          ...clock,
        },
        zone,
      );
    }
    const month = MONTHS.indexOf(groups.month.toLowerCase()) + 1;
    const day = Number(groups.day);
    const dated = (year: number) =>
      realDate(year, month, day)
        ? wallTimeToEpoch({ year, month, day, ...clock }, zone)
        : undefined;
    if (groups.year !== undefined) return dated(Number(groups.year));
    const thisYear = dated(today.year);
    if (thisYear !== undefined && now - thisYear < YEAR_WRAP_MS) return thisYear;
    return dated(today.year + 1);
  } catch {
    // An unknown zone name: say nothing rather than assume another zone.
    return undefined;
  }
}
