const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** A reset beyond this window is not trusted as a current provider statement. */
const MAX_RESET_AHEAD_MS = 7 * DAY_MS;

const UNIT_MS: Record<string, number> = {
  s: 1_000,
  sec: 1_000,
  secs: 1_000,
  second: 1_000,
  seconds: 1_000,
  m: MINUTE_MS,
  min: MINUTE_MS,
  mins: MINUTE_MS,
  minute: MINUTE_MS,
  minutes: MINUTE_MS,
  h: HOUR_MS,
  hr: HOUR_MS,
  hrs: HOUR_MS,
  hour: HOUR_MS,
  hours: HOUR_MS,
  d: DAY_MS,
  day: DAY_MS,
  days: DAY_MS,
};

function unitMs(value: string | undefined, fallback: number): number {
  return (value && UNIT_MS[value.toLowerCase()]) || fallback;
}

function bounded(result: number | null, now: number): number | null {
  if (result === null || !Number.isFinite(result)) return null;
  const ahead = result - now;
  // A provider can report a reset a few seconds in the past; keep that. Never
  // invent a future time or accept an absurd one.
  return ahead > MAX_RESET_AHEAD_MS || ahead < -MINUTE_MS ? null : result;
}

function epochFrom(value: string): number | null {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  // Seconds vs milliseconds: provider codes use both.
  return numeric >= 1_000_000_000_000 ? numeric : numeric * 1_000;
}

/**
 * Parse a provider's own reset statement. Returns epoch milliseconds, or null
 * when the text is absent, ambiguous or outside a bounded window. This is
 * display data only: it never schedules a timer, retry or background wake.
 */
export function parseProviderResetHint(message: string, now = Date.now()): number | null {
  if (!message) return null;

  const resetSeconds = message.match(/resets?_in_seconds["']?\s*[:=]\s*(\d+(?:\.\d+)?)/i);
  if (resetSeconds) {
    return bounded(now + Number(resetSeconds[1]) * 1_000, now);
  }

  const duration = message.match(
    /\b(?:resets?|reset)[_\s-]*(?:in|after)[_\s:=]*(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)\b/i,
  );
  if (duration) {
    return bounded(now + Number(duration[1]) * unitMs(duration[2], MINUTE_MS), now);
  }

  const retryAfter = message.match(
    /\bretry[_\s-]*after[_\s:=]*(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)?\b/i,
  );
  if (retryAfter) {
    return bounded(now + Number(retryAfter[1]) * unitMs(retryAfter[2], 1_000), now);
  }

  const resetEpoch = message.match(
    /\b(?:resets?|reset)[_\s]*at[_\s:=]*["']?(\d{9,13})\b|\|(\d{9,13})(?:\D|$)/i,
  );
  if (resetEpoch) {
    const epoch = epochFrom(resetEpoch[1] ?? resetEpoch[2]!);
    if (epoch !== null) return bounded(epoch, now);
  }

  const iso = message.match(
    /\b(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2}))\b/,
  );
  if (iso) {
    const parsed = Date.parse(iso[1]!);
    if (!Number.isNaN(parsed)) return bounded(parsed, now);
  }

  const clock = message.match(
    /\bresets?(?:\s+at)?\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b(?:\s*\(([A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)+)\))?/i,
  );
  if (clock) {
    const hour12 = Number(clock[1]);
    const minute = Number(clock[2] ?? "0");
    if (hour12 >= 1 && hour12 <= 12 && minute >= 0 && minute < 60) {
      const meridiem = clock[3]!.toLowerCase();
      const hour = (hour12 % 12) + (meridiem === "pm" ? 12 : 0);
      return bounded(nextWallClock(hour, minute, clock[4], now), now);
    }
  }

  const clock24 = message.match(
    /\bresets?(?:\s+at)?\s+(\d{1,2}):(\d{2})(?!\s*(?:am|pm))\b(?:\s*\(([A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)+)\))?/i,
  );
  if (clock24) {
    const hour = Number(clock24[1]);
    const minute = Number(clock24[2]);
    if (hour >= 0 && hour < 24 && minute >= 0 && minute < 60) {
      return bounded(nextWallClock(hour, minute, clock24[3], now), now);
    }
  }

  return null;
}

/** Next occurrence of a wall-clock time, in the host zone or an explicit IANA zone. */
function nextWallClock(
  hour: number,
  minute: number,
  zone: string | undefined,
  now: number,
): number | null {
  if (zone && !isValidTimeZone(zone)) return null;
  const base = zone ? zonedParts(now, zone) : localParts(now);
  if (!base) return null;
  let candidate = zone
    ? zonedEpoch(base.year, base.month, base.day, hour, minute, zone)
    : new Date(base.year, base.month - 1, base.day, hour, minute, 0, 0).getTime();
  if (candidate === null) return null;
  if (candidate <= now) {
    const nextDay = zone
      ? zonedEpoch(base.year, base.month, base.day + 1, hour, minute, zone)
      : new Date(base.year, base.month - 1, base.day + 1, hour, minute, 0, 0).getTime();
    if (nextDay === null) return null;
    candidate = nextDay;
  }
  return candidate;
}

interface WallParts {
  year: number;
  month: number;
  day: number;
}

function localParts(now: number): WallParts | null {
  const date = new Date(now);
  if (Number.isNaN(date.getTime())) return null;
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

function isValidTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

function zonedParts(now: number, zone: string): WallParts | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(now));
    const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    const year = read("year");
    const month = read("month");
    const day = read("day");
    if (![year, month, day].every(Number.isFinite)) return null;
    return { year, month, day };
  } catch {
    return null;
  }
}

/** Resolve a wall-clock time in an IANA zone without a date library. */
function zonedEpoch(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  zone: string,
): number | null {
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = target;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(guess));
    const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    const actual = Date.UTC(
      read("year"),
      read("month") - 1,
      read("day"),
      read("hour"),
      read("minute"),
    );
    if (!Number.isFinite(actual)) return null;
    const delta = target - actual;
    if (delta === 0) return guess;
    guess += delta;
  }
  return null;
}
