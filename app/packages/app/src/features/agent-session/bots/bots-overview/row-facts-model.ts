import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import type { TaskBudgetSnapshot } from "@getpaseo/protocol/task-budgets";
import {
  costWarningReached,
  knownAmount,
  reportedAmount,
} from "@/features/agent-session/task-usage";
import { isCheckInSchedule } from "../check-ins/model";
import type { Dot, DotChat, BotsProject } from "../model";

/** The newest saved chat of each bot that is attached to an agent on a computer. */
export function newestAgentChatByDot(chats: readonly DotChat[]): Map<string, DotChat> {
  const newest = new Map<string, DotChat>();
  for (const chat of chats) {
    if (!chat.agentId || !chat.serverId || chat.archivedAt) continue;
    const current = newest.get(chat.dotId);
    if (!current || chat.createdAt >= current.createdAt) newest.set(chat.dotId, chat);
  }
  return newest;
}

export type BotScheduleFact =
  | { kind: "none" }
  | { kind: "multiple" }
  | { kind: "active"; scheduleId: string; nextRunAt: string | null }
  | { kind: "paused"; scheduleId: string };

/**
 * What the host reports about the schedules that wake one agent. Only a schedule whose target is
 * this agent counts; with more than one, the row defers to the full scheduler instead of guessing.
 */
export function scheduleFactForAgent(
  schedules: readonly ScheduleSummary[],
  agentId: string,
): BotScheduleFact {
  // Check-ins are separate schedules on the same chat and are managed with the Bot's check-ins.
  const own = schedules.filter(
    (entry) =>
      entry.target.type === "agent" &&
      entry.target.agentId === agentId &&
      entry.status !== "completed" &&
      !isCheckInSchedule(entry),
  );
  if (own.length === 0) return { kind: "none" };
  if (own.length > 1) return { kind: "multiple" };
  const [schedule] = own;
  if (schedule.status === "paused") return { kind: "paused", scheduleId: schedule.id };
  return { kind: "active", scheduleId: schedule.id, nextRunAt: schedule.nextRunAt };
}

/** A short "next run" phrase from the host's own timestamp, or null when the host gave none. */
export function formatNextRun(iso: string | null, now: number, locale?: string): string | null {
  if (!iso) return null;
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return null;
  const date = new Date(at);
  const sameDay = new Date(now).toDateString() === date.toDateString();
  const time = date.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  return sameDay
    ? time
    : `${date.toLocaleDateString(locale, { month: "short", day: "numeric" })} ${time}`;
}

export function projectNameByDot(
  projects: readonly BotsProject[] | undefined,
): Map<string, string> {
  const names = new Map<string, string>();
  for (const project of projects ?? []) {
    for (const dotId of project.dotIds) {
      if (!names.has(dotId)) names.set(dotId, project.name.trim());
    }
  }
  return names;
}

export interface BotCostFact {
  /** USD as the provider last reported it, formatted. Null when the provider reported none. */
  amount: string | null;
  overWarning: boolean;
}

export function botCostFact(cost: number | undefined, threshold: number | null): BotCostFact {
  const known = knownAmount(cost);
  return {
    amount: known === null ? null : reportedAmount(known),
    overWarning: costWarningReached(threshold, known),
  };
}

export interface BotBudgetStop {
  state: "requested" | "stopped" | "refused";
  reason: "running_time" | "reported_cost" | null;
}

/**
 * Only what the host reported about a task limit. "off" and "armed" say nothing about the row, and
 * "stopped" means the host settled a cancellation, not that a provider stopped billing.
 */
export function budgetStopFact(
  snapshot: Pick<TaskBudgetSnapshot, "stop" | "reason"> | null | undefined,
): BotBudgetStop | null {
  if (!snapshot) return null;
  if (snapshot.stop === "requested") return { state: "requested", reason: snapshot.reason };
  if (snapshot.stop === "execution_stopped") return { state: "stopped", reason: snapshot.reason };
  if (snapshot.stop === "refused") return { state: "refused", reason: snapshot.reason };
  return null;
}

export interface BotRowFacts {
  budgetStop: BotBudgetStop | null;
  cost: BotCostFact | null;
  schedule: BotScheduleFact;
  /** True once this bot's computer answered the schedule read. Absent facts are unknown, not none. */
  scheduleKnown: boolean;
  project: string | null;
}

export const EMPTY_ROW_FACTS: BotRowFacts = {
  budgetStop: null,
  cost: null,
  schedule: { kind: "none" },
  scheduleKnown: false,
  project: null,
};

export type { Dot };
