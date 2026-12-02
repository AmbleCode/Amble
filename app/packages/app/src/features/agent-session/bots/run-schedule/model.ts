import { SongRunScheduleSchema, type SongRunSchedule } from "@getpaseo/protocol/song-creation";
import { describeCron, validateCron } from "@/utils/schedule-format";

/** A new Bot runs every hour unless the person chooses otherwise (owner decision, ADR-0360). */
export const DEFAULT_RUN_SCHEDULE: SongRunSchedule = { type: "hourly" };

/** The host refuses a Bot schedule that can run more often than this. */
const FLOOR_MINUTES = 15;

/** Values a numeric cron field names, or null for a form this check does not read. */
function fieldValues(field: string, min: number, max: number): number[] | null {
  const values = new Set<number>();
  for (const part of field.split(",")) {
    const match = /^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part);
    if (!match) return null;
    const [, base, from, to, step] = match;
    const start = base === "*" ? min : Number(from);
    let end = base === "*" || (step && !to) ? max : Number(to ?? from);
    end = Math.min(end, max);
    for (let value = start; value <= end; value += Number(step ?? 1) || 1) values.add(value);
  }
  return [...values].sort((a, b) => a - b);
}

function runsTooOften(expression: string): boolean {
  const [minuteField = "", hourField = ""] = expression.trim().split(/\s+/);
  const minutes = fieldValues(minuteField, 0, 59);
  const hours = fieldValues(hourField, 0, 23);
  if (!minutes?.length) return false;
  if (minutes.some((value, index) => index > 0 && value - minutes[index - 1]! < FLOOR_MINUTES))
    return true;
  const backToBack = !hours || hours.some((hour) => hours.includes((hour + 1) % 24));
  return backToBack && 60 - minutes[minutes.length - 1]! + minutes[0]! < FLOOR_MINUTES;
}

/** Why a choice cannot be created, or null. The host stays the authority and checks it again. */
export function runScheduleProblem(schedule: SongRunSchedule): string | null {
  if (schedule.type !== "cron") return null;
  const invalid = validateCron(schedule.expression);
  if (invalid) return invalid;
  if (runsTooOften(schedule.expression)) return "Bots can run at most once every 15 minutes.";
  return SongRunScheduleSchema.safeParse(schedule).success ? null : "Enter a shorter schedule.";
}

/** The choice in words, as shown before a Bot chat is sent. */
export function runScheduleSummary(schedule: SongRunSchedule): string {
  if (schedule.type === "off") return "Off";
  if (schedule.type === "hourly") return "Every hour";
  const words =
    describeCron({
      type: "cron",
      expression: schedule.expression,
      ...(schedule.timezone ? { timezone: schedule.timezone } : {}),
    }) ?? schedule.expression;
  return schedule.timezone && !words.includes(schedule.timezone)
    ? `${words} (${schedule.timezone})`
    : words;
}
