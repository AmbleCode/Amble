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

/** Briefs on other conversations: one Bot at a time is the Chief of Staff. */
export function otherMorningBriefs(
  schedules: readonly ScheduleSummary[],
  agentId: string,
): ScheduleSummary[] {
  return schedules.filter(
    (schedule) =>
      schedule.name === MORNING_BRIEF_NAME &&
      schedule.status !== "completed" &&
      schedule.target.type === "agent" &&
      schedule.target.agentId !== agentId,
  );
}

export interface CoveredBot {
  id: string;
  name: string;
  /** Its conversations on this computer; leaving the Bot out leaves these out. */
  agentIds: string[];
  covered: boolean;
}

/** The other Bots with a conversation on this computer, covered unless left out. */
export function coveredBots(
  data: {
    dots: readonly { id: string; name: string }[];
    chats: readonly { dotId: string; serverId: string | null; agentId: string | null }[];
  },
  serverId: string,
  chiefDotId: string,
  leftOut: readonly string[],
): CoveredBot[] {
  const out = new Set(leftOut);
  return data.dots.flatMap((dot) => {
    if (dot.id === chiefDotId) return [];
    const agentIds = data.chats.flatMap((chat) =>
      chat.dotId === dot.id && chat.serverId === serverId && chat.agentId ? [chat.agentId] : [],
    );
    if (!agentIds.length) return [];
    const covered = !agentIds.some((id) => out.has(id));
    return [{ id: dot.id, name: dot.name, agentIds, covered }];
  });
}

/** The left-out list after one Bot is switched on or off. */
export function leftOutAfter(
  leftOut: readonly string[],
  bot: CoveredBot,
  covered: boolean,
): string[] {
  const rest = leftOut.filter((id) => !bot.agentIds.includes(id));
  return covered ? rest : [...rest, ...bot.agentIds].slice(0, 200);
}

/** The host recognises this name and adds what is waiting at each look. */
export const CHIEF_LOOK_NAME = "Chief of Staff look";

export const CHIEF_LOOK_PROMPT = [
  "Look across my Bots using the list below and whatever sources are connected here.",
  "Say only what needs me now, most urgent first. If nothing does, reply exactly: Nothing needs you.",
  "Do not send, change, delete or buy anything.",
].join("\n");

/** How often it looks on weekdays. The choices follow OpenBot's. */
export const LOOK_CHOICES = [
  { key: "lookHourly", cron: "0 * * * 1-5" },
  { key: "lookFour", cron: "0 */4 * * 1-5" },
  { key: "lookTwice", cron: "0 12,16 * * 1-5" },
  { key: "lookOnce", cron: "0 14 * * 1-5" },
] as const;

export function findLooks(schedules: readonly ScheduleSummary[]): ScheduleSummary[] {
  return schedules.filter(
    (schedule) =>
      schedule.name === CHIEF_LOOK_NAME &&
      schedule.status !== "completed" &&
      schedule.target.type === "agent",
  );
}

export const onAgent = (schedule: ScheduleSummary, agentId: string): boolean =>
  schedule.target.type === "agent" && schedule.target.agentId === agentId;
