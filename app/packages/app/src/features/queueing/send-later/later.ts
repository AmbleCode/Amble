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

/** A leading duration ("2h30m") or clock time ("9:30 pm"), and the text after it. */
function readWhen(input: string, now: number): ParsedLater | null {
  const text = input.trim();
  if (!text) return null;

  const reset = RESET.exec(text);
  if (reset) return { when: { kind: "reset" }, message: text.slice(reset[0].length).trim() };

  const clock = CLOCK_TIME.exec(text);
  if (clock && (clock[2] !== undefined || clock[3] !== undefined)) {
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
    return {
      when: { kind: "at", at: nextClockTime(hour, minute, now) },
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

/** The sheet's whole field is the time; trailing words make it invalid rather than a message. */
export function parseLaterWhen(input: string, now: number): LaterWhen | null {
  const parsed = readWhen(input, now);
  return parsed && parsed.message.length === 0 ? parsed.when : null;
}

/** "In 2h", "At 9:30 PM", "When usage resets". */
export function describeLaterWhen(when: LaterWhen, now: number, locale?: string): string {
  if (when.kind === "reset") return "When usage resets";
  if (when.kind === "at")
    return `At ${formatWaitingClock(new Date(when.at).toISOString(), locale)}`;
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
