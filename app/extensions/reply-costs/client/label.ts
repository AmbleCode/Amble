function formatTotal(usd: number): string {
  return usd < 1 ? `$${usd.toFixed(3)}` : `$${usd.toFixed(2)}`;
}

/** What the sidebar row says about today. A cost appears only when a provider reported one. */
export function todayLabel(totals: {
  replies: number;
  priced: number;
  costUsd: number | null;
}): string {
  if (totals.costUsd === null)
    return totals.replies === 1 ? "1 reply" : `${totals.replies} replies`;
  return formatTotal(totals.costUsd);
}

/** Says how much of the day a total covers, or null when it covers all of it. */
export function coverageLabel(totals: { replies: number; priced: number }): string | null {
  if (totals.priced === 0 || totals.priced === totals.replies) return null;
  return `Cost from ${totals.priced} of ${totals.replies} replies; the rest reported none.`;
}
