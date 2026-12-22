// The Bot's morning brief in Bot settings: one weekday schedule on the open chat, with a fixed name
// the host recognises (it adds what is waiting across your Bots at each run). The idea and the 8:00
// weekday default are adapted from OpenBot (CopilotKit/OpenBot), MIT, Copyright (c) 2026 CopilotKit.
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";

export const MORNING_BRIEF_NAME = "Morning brief";
export const DEFAULT_BRIEF_TIME = "08:00";

/** What each run asks. The person can change it where schedules are edited. */
export const MORNING_BRIEF_PROMPT = [
  "Give me my morning brief.",
  "Start with a short read of the day, then what needs me, most urgent first, then what my Bots are working on. Use the list below and whatever sources are connected here, and say which you could not check.",
  "Where it helps, draft a first step for me to review. Do not send, change, delete or buy anything.",
].join("\n");

/** "08:00" from "8", "8:5" is refused; null when it is not a time of day. */
export function parseBriefTime(text: string): string | null {
  const match = /^\s*(\d{1,2})(?::(\d{2}))?\s*$/.exec(text);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2] ?? "0");
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** Weekdays at the given time. */
export function briefCron(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  return `${minute} ${hour} * * 1-5`;
}

/** The time of a schedule this section wrote; null for a cadence edited to something else. */
export function briefTimeOf(cadence: ScheduleSummary["cadence"]): string | null {
  if (cadence.type !== "cron") return null;
  const match = /^(\d{1,2}) (\d{1,2}) \* \* 1-5$/.exec(cadence.expression);
  return match ? parseBriefTime(`${match[2]}:${match[1]!.padStart(2, "0")}`) : null;
}

export function findMorningBrief(
  schedules: readonly ScheduleSummary[],
  agentId: string,
): ScheduleSummary | null {
  return (
    schedules.find(
      (schedule) =>
        schedule.name === MORNING_BRIEF_NAME &&
        schedule.status !== "completed" &&
        schedule.target.type === "agent" &&
        schedule.target.agentId === agentId,
    ) ?? null
  );
}
