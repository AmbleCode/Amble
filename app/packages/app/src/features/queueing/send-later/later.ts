import { formatWaitingClock } from "./model";

/** When a "Send later" message should go. */
export type LaterWhen =
  | { kind: "delay"; ms: number }
  | { kind: "at"; at: number }
  | { kind: "reset" };

export interface ParsedLater {
  when: LaterWhen;
  message: string;
}

const LATER_COMMAND = /^\/later(?:\s+([\s\S]*))?$/i;
const DURATION_PART =
  /^\s*(\d+(?:\.\d+)?)\s*(d|day|days|h|hr|hrs|hour|hours|m|min|mins|minute|minutes)(?![a-z])/i;
const CLOCK_TIME = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i;
const RESET = /^reset\b/i;
const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:\s+([\s\S]*))?$/;
/** A dated send may be at most this far ahead, matching Defer's 30-day horizon. */
const MAX_DATED_MS = 30 * 86_400_000;
/** A date without a clock means that morning. */
const DATED_DEFAULT_HOUR = 9;

const UNIT_MS: Record<string, number> = {
  d: 86_400_000,
  day: 86_400_000,
  days: 86_400_000,
  h: 3_600_000,
  hr: 3_600_000,
  hrs: 3_600_000,
  hour: 3_600_000,
  hours: 3_600_000,
  m: 60_000,
  min: 60_000,
  mins: 60_000,
  minute: 60_000,
  minutes: 60_000,
};

function nextClockTime(hour: number, minute: number, now: number): number {
  const candidate = new Date(now);
  candidate.setHours(hour, minute, 0, 0);
  if (candidate.getTime() <= now + 30_000) candidate.setDate(candidate.getDate() + 1);
  return candidate.getTime();
}

/** The hour and minute a clock match names, or null when it is out of range. */
function readClock(clock: RegExpExecArray): { hour: number; minute: number } | null {
  const rawHour = Number.parseInt(clock[1], 10);
  const minute = clock[2] ? Number.parseInt(clock[2], 10) : 0;
  const meridiem = clock[3]?.toLowerCase();
  if (minute > 59) return null;
  let hour = rawHour;
  if (meridiem) {
    if (rawHour < 1 || rawHour > 12) return null;
    hour = (rawHour % 12) + (meridiem === "pm" ? 12 : 0);
  }
  if (hour > 23) return null;
  return { hour, minute };
}

/**
 * A local calendar day, optionally followed by the same clock grammar as a bare clock time.
 * A date with no clock means 09:00 that morning. Invalid days, DST gaps, past instants and
 * anything past 30 days are rejected rather than rolled somewhere else.
 */
function readCalendarDate(match: RegExpExecArray, now: number): ParsedLater | null {
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1) return null;
  let rest = match[4]?.trim() ?? "";
  let hour = DATED_DEFAULT_HOUR;
  let minute = 0;
  const clock = rest ? CLOCK_TIME.exec(rest) : null;
  if (clock && (clock[2] !== undefined || clock[3] !== undefined)) {
    const parsedClock = readClock(clock);
    if (!parsedClock) return null;
    hour = parsedClock.hour;
    minute = parsedClock.minute;
    rest = rest.slice(clock[0].length).trim();
  }
  const at = new Date(now);
  at.setFullYear(year, month - 1, day);
  at.setHours(hour, minute, 0, 0);
  if (
    at.getFullYear() !== year ||
    at.getMonth() !== month - 1 ||
    at.getDate() !== day ||
    at.getHours() !== hour ||
    at.getMinutes() !== minute
  )
    return null;
  const instant = at.getTime();
  if (instant <= now || instant - now > MAX_DATED_MS) return null;
  return { when: { kind: "at", at: instant }, message: rest };
}

/** A leading duration ("2h30m") or clock time ("9:30 pm"), and the text after it. */
function readWhen(input: string, now: number): ParsedLater | null {
  const text = input.trim();
  if (!text) return null;

  const reset = RESET.exec(text);
  if (reset) return { when: { kind: "reset" }, message: text.slice(reset[0].length).trim() };

  const date = CALENDAR_DATE.exec(text);
  if (date) return readCalendarDate(date, now);

  const clock = CLOCK_TIME.exec(text);
  if (clock && (clock[2] !== undefined || clock[3] !== undefined)) {
    const parsedClock = readClock(clock);
    if (!parsedClock) return null;
    return {
      when: { kind: "at", at: nextClockTime(parsedClock.hour, parsedClock.minute, now) },
      message: text.slice(clock[0].length).trim(),
    };
  }

  let total = 0;
  let rest = text;
  for (;;) {
    const part = DURATION_PART.exec(rest);
    if (!part) break;
    total += Number.parseFloat(part[1]) * (UNIT_MS[part[2].toLowerCase()] ?? 0);
    rest = rest.slice(part[0].length);
  }
  if (total > 0) return { when: { kind: "delay", ms: Math.round(total) }, message: rest.trim() };
  return null;
}

/**
 * `/later 2h …`, `/later 9:30 pm …` and `/later reset …`. The message is everything after the
 * time; a message that starts with a word (not a number) is never read as a duration.
 */
export function parseLaterCommand(text: string, now: number): ParsedLater | null {
  const match = LATER_COMMAND.exec(text.trim());
  if (!match) return null;
  return readWhen(match[1] ?? "", now);
}

/**
 * Send later belongs to the "Queue" choice of Default send. It reads the person's saved choice,
 * not the running turn's behavior, so idle and busy chats offer the same thing. Messages already
 * scheduled stay listed and cancellable under every choice.
 */
export function offersSendLater(sendBehavior: "interrupt" | "steer" | "queue"): boolean {
  return sendBehavior === "queue";
}

/** The sheet's whole field is the time; trailing words make it invalid rather than a message. */
export function parseLaterWhen(input: string, now: number): LaterWhen | null {
  const parsed = readWhen(input, now);
  return parsed && parsed.message.length === 0 ? parsed.when : null;
}

/** "In 2h", "At 9:30 PM", "At 9:00 AM on Dec 10", "When usage resets". */
export function describeLaterWhen(when: LaterWhen, now: number, locale?: string): string {
  if (when.kind === "reset") return "When usage resets";
  if (when.kind === "at") {
    const at = new Date(when.at);
    const clock = formatWaitingClock(at.toISOString(), locale) ?? "";
    const today = new Date(now);
    const sameDay =
      at.getFullYear() === today.getFullYear() &&
      at.getMonth() === today.getMonth() &&
      at.getDate() === today.getDate();
    if (sameDay) return `At ${clock}`;
    const day = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(at);
    return `At ${clock} on ${day}`;
  }
  const minutes = Math.round(when.ms / 60_000);
  if (minutes < 60) return `In ${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest > 0 ? `In ${hours}h ${rest}m` : `In ${hours}h`;
}

export function laterRunAt(when: LaterWhen, now: number): number | null {
  if (when.kind === "delay") return now + when.ms;
  if (when.kind === "at") return when.at;
  return null;
}

/** Why a typed `/later` is refused here, so the draft is kept rather than sent now. */
export function sendLaterRefusal(offered: boolean, text: string): string | null {
  if (offered || !/^\/later\b/i.test(text.trim())) return null;
  return 'Set Default send to "Queue" to use /later.';
}
