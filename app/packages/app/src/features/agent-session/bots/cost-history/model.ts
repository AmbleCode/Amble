import type { BotCostDay } from "@getpaseo/protocol/bot-cost-history";

export const COST_HISTORY_DAYS = 30;

export type BotCostPeriodState =
  | { state: "reported"; costUsd: number }
  | { state: "not_reported" }
  | { state: "no_runs" };

export interface BotCostSummary {
  thisWeek: BotCostPeriodState;
  lastWeek: BotCostPeriodState;
  comparison: "up" | "down" | "same" | null;
}

export type BotCostBarState = "reported" | "not_reported" | "no_runs";

export interface BotCostBar {
  date: string;
  state: BotCostBarState;
  costUsd: number | null;
  /** 0..1 against the largest reported day in the window. */
  ratio: number;
}

export interface BotCostHistoryView extends BotCostSummary {
  bars: BotCostBar[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseDayKey(key: string): number {
  const [year, month, day] = key.split("-").map(Number);
  return Date.UTC(year!, month! - 1, day!);
}

function formatDayKey(epochMs: number): string {
  const date = new Date(epochMs);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** The local calendar date key for `date`. */
export function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Calendar-day arithmetic on date keys, independent of DST. */
export function addDays(key: string, days: number): string {
  return formatDayKey(parseDayKey(key) + days * DAY_MS);
}

/** Monday at local midnight for the week holding `key`. */
export function weekStart(key: string): string {
  const weekday = new Date(parseDayKey(key)).getUTCDay();
  return addDays(key, -((weekday + 6) % 7));
}

/** Formats a USD amount without adding precision the provider did not report. */
export function formatCostUsd(amount: number): string {
  const safe = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const maximumFractionDigits = safe === 0 ? 0 : safe < 1 ? 4 : 2;
  return `$${safe.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits,
  })}`;
}

export function summarizeBotCostPeriod(
  days: readonly BotCostDay[],
  from: string,
  to: string,
): BotCostPeriodState {
  let replies = 0;
  let priced = 0;
  let cost = 0;
  for (const day of days) {
    if (day.date < from || day.date > to) continue;
    replies += day.replies;
    priced += day.priced;
    if (day.priced > 0) cost += day.costUsd ?? 0;
  }
  if (replies <= 0) return { state: "no_runs" };
  if (priced <= 0) return { state: "not_reported" };
  return { state: "reported", costUsd: Math.round(cost * 1e6) / 1e6 };
}

function comparePeriods(
  current: BotCostPeriodState,
  previous: BotCostPeriodState,
): BotCostSummary["comparison"] {
  if (current.state !== "reported" || previous.state !== "reported") return null;
  if (formatCostUsd(current.costUsd) === formatCostUsd(previous.costUsd)) return "same";
  if (current.costUsd > previous.costUsd) return "up";
  if (current.costUsd < previous.costUsd) return "down";
  return "same";
}

export function buildBotCostHistoryView(
  days: readonly BotCostDay[],
  today = localDateKey(),
): BotCostHistoryView {
  const monday = weekStart(today);
  const thisWeek = summarizeBotCostPeriod(days, monday, today);
  const lastWeek = summarizeBotCostPeriod(days, addDays(monday, -7), addDays(monday, -1));
  const byDate = new Map(days.map((day) => [day.date, day]));
  const window = Array.from({ length: COST_HISTORY_DAYS }, (_, index) => {
    const date = addDays(today, index - (COST_HISTORY_DAYS - 1));
    const day = byDate.get(date);
    if (!day || day.replies <= 0) return { date, state: "no_runs" as const, costUsd: null };
    if (day.priced <= 0) return { date, state: "not_reported" as const, costUsd: null };
    return { date, state: "reported" as const, costUsd: day.costUsd ?? 0 };
  });
  const maxCost = window.reduce(
    (max, day) =>
      day.state === "reported" && day.costUsd !== null ? Math.max(max, day.costUsd) : max,
    0,
  );
  const bars = window.map((day): BotCostBar => {
    const ratio =
      day.state === "reported" && maxCost > 0 && day.costUsd !== null ? day.costUsd / maxCost : 0;
    return { date: day.date, state: day.state, costUsd: day.costUsd, ratio };
  });
  return { thisWeek, lastWeek, comparison: comparePeriods(thisWeek, lastWeek), bars };
}
