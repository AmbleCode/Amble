// The inbox's reports by the day they arrived. Adapted from inboxDays in Hermes Conduit
// desktop (MIT, Copyright (c) 2026 Eric).
import type { BotReport } from "@getpaseo/protocol/bot-knowledge";

export interface ReportDay {
  /** Stays the same when "Today" turns into "Yesterday". */
  key: string;
  relative: "Today" | "Yesterday" | null;
  /** A time on that day, to write its date with. */
  at: number;
  reports: BotReport[];
}

/** In the list's order, newest first. */
export function reportDays(reports: readonly BotReport[], now: number): ReportDay[] {
  const today = new Date(now).toDateString();
  const before = new Date(now);
  before.setDate(before.getDate() - 1);
  const yesterday = before.toDateString();
  const days: ReportDay[] = [];
  for (const report of reports) {
    const key = new Date(report.createdAt).toDateString();
    const last = days.at(-1);
    if (last?.key === key) {
      last.reports.push(report);
      continue;
    }
    let relative: ReportDay["relative"] = null;
    if (key === today) relative = "Today";
    else if (key === yesterday) relative = "Yesterday";
    days.push({ key, relative, at: report.createdAt, reports: [report] });
  }
  return days;
}
