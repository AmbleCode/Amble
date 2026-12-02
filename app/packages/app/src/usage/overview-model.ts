import type { UsageReportEntry, UsageWindow } from "./types";

export interface UsageReportGroup {
  sourceId: string;
  label: string;
  reports: UsageReportEntry[];
}

/**
 * Reports grouped by provider (`sourceId`). A provider can have several signed-in accounts, each
 * its own report. Providers keep the order in which they first appear and accounts keep their
 * relative order within a provider; nothing is floated, merged or dropped, so the list stays
 * stable across refreshes and a host that reports one account per provider yields one-report groups.
 */
export function groupUsageReports(reports: readonly UsageReportEntry[]): UsageReportGroup[] {
  const groups = new Map<string, UsageReportGroup>();
  for (const entry of reports) {
    const group = groups.get(entry.sourceId) ?? {
      sourceId: entry.sourceId,
      label: entry.sourceLabel,
      reports: [],
    };
    group.reports.push(entry);
    groups.set(entry.sourceId, group);
  }
  return [...groups.values()];
}

/** Reports ordered so every account of one provider is adjacent. */
export function orderReportsByProvider(reports: readonly UsageReportEntry[]): UsageReportEntry[] {
  return groupUsageReports(reports).flatMap((group) => group.reports);
}

/** What an account drawer says about the account without opening it. Never a guessed number. */
export type AccountSummary =
  | { kind: "weekly"; percent: number }
  | { kind: "monthly"; percent: number }
  | { kind: "failed" }
  | { kind: "unavailable" };

const WEEKLY_WINDOW = /weekly|week|7[ -]?days?/i;

function remainingPercent(window: UsageWindow): number | null {
  const percent = window.remainingPct ?? (window.usedPct != null ? 100 - window.usedPct : null);
  return percent != null && Number.isFinite(percent)
    ? Math.round(Math.max(0, Math.min(100, percent)))
    : null;
}

/**
 * The tightest weekly allowance the report states, as percent remaining. Without a computable window the summary is "unavailable".
 */
export function summarizeAccount(entry: UsageReportEntry): AccountSummary {
  if (entry.report.status === "error") return { kind: "failed" };
  if (entry.report.status !== "available") return { kind: "unavailable" };
  const { windows } = entry.report;
  const percentages = windows
    .filter((window) => WEEKLY_WINDOW.test(`${window.id} ${window.label}`))
    .map(remainingPercent)
    .filter((percent): percent is number => percent != null);
  if (percentages.length === 0) return { kind: "unavailable" };
  return { kind: "weekly", percent: Math.min(...percentages) };
}

/** Drawer state keyed by report id, so it survives a refresh that replaces the entries. */
export interface DrawerState {
  expanded: ReadonlySet<string>;
  /** Drawers opened at least once keep their card mounted (hidden) when collapsed. */
  visited: ReadonlySet<string>;
}

export const EMPTY_DRAWER_STATE: DrawerState = { expanded: new Set(), visited: new Set() };

export function toggleDrawer(state: DrawerState, id: string): DrawerState {
  const expanded = new Set(state.expanded);
  if (expanded.has(id)) expanded.delete(id);
  else expanded.add(id);
  return { expanded, visited: new Set(state.visited).add(id) };
}

/** The reports a search leaves visible, in their original order. Matches provider, account label and report id. */
export function filterUsageReports(
  reports: readonly UsageReportEntry[],
  query: string,
): UsageReportEntry[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...reports];
  return reports.filter((entry) =>
    [entry.sourceLabel, entry.account.label ?? "", entry.id].some((field) =>
      field.toLowerCase().includes(needle),
    ),
  );
}
