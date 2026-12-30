import type { ReplyCostsSummary } from "@getpaseo/protocol/reply-costs";

export interface MonthlySpendState {
  /** True once the month's priced cost reaches the cap. */
  limited: boolean;
  limitUsd: number | null;
  spentUsd: number;
  /** Null when there is no cap. */
  remainingUsd: number | null;
  /** Replies without a provider-reported price; they never count toward the cap. */
  unpriced: number;
  monthStart: string;
  monthEnd: string;
}

/** Local calendar-month bounds, matching the sidebar's local-day "today". */
export function localMonthBounds(now = new Date()): { start: string; end: string } {
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0, 0);
  return { start: start.toISOString(), end: end.toISOString() };
}

/**
 * The monthly spend cap derived from the reply-cost ledger. Only provider-reported prices count:
 * unpriced calls are visible in `unpriced` but never block or consume the cap.
 */
export function evaluateMonthlyLimit(input: {
  limitUsd: number | null | undefined;
  summary: Pick<ReplyCostsSummary, "costUsd" | "priced" | "replies">;
  now?: Date;
}): MonthlySpendState {
  const limitUsd =
    typeof input.limitUsd === "number" && Number.isFinite(input.limitUsd) && input.limitUsd >= 0
      ? input.limitUsd
      : null;
  const spentUsd = input.summary.costUsd ?? 0;
  const { start, end } = localMonthBounds(input.now ?? new Date());
  const remainingUsd = limitUsd === null ? null : Math.max(0, limitUsd - spentUsd);
  return {
    limited: limitUsd !== null && spentUsd >= limitUsd,
    limitUsd,
    spentUsd: Math.round(spentUsd * 1000) / 1000,
    remainingUsd: remainingUsd === null ? null : Math.round(remainingUsd * 1000) / 1000,
    unpriced: Math.max(0, input.summary.replies - input.summary.priced),
    monthStart: start,
    monthEnd: end,
  };
}

export function formatUsd(usd: number): string {
  return Number.isInteger(usd) ? `$${usd.toFixed(0)}` : `$${usd.toFixed(2)}`;
}

const SPEND_LIMIT_PREFIX = "Monthly API spending limit reached";

/**
 * Whether a failure is the host's own cap rather than a provider's. The wording reads like a
 * provider usage limit, so account switching must not treat it as one.
 */
export function isSpendLimitRefusal(failure: string): boolean {
  return failure.includes(SPEND_LIMIT_PREFIX);
}

/** Plain refusal shown to the person whose new message was held. */
export function spendLimitMessage(state: MonthlySpendState): string {
  const limit = state.limitUsd === null ? "$0" : formatUsd(state.limitUsd);
  return (
    `${SPEND_LIMIT_PREFIX} (${formatUsd(state.spentUsd)} of ${limit} this month). ` +
    "New turns are paused until next month or until the limit is raised or removed in Settings > " +
    "This computer > API spending."
  );
}
