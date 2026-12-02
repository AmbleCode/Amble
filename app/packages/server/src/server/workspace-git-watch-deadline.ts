/**
 * Amble-owned helper.
 *
 * A plain `setTimeout(..., 10_000)` deadline measures wall time. When the daemon's
 * event loop stalls (the 2026-11-07 daemon log shows stalls of 18 s to 161 s), every
 * pending readdir completion is queued behind the stall, but the expired timer runs
 * first in the next loop turn, so the deadline always wins against a watcher that was
 * making progress. The result was a false "watcher failed" and a permanent switch to
 * degraded polling.
 *
 * This deadline measures time the loop was actually available: it ticks on a short
 * interval, and whenever a tick arrives much later than scheduled, the excess is
 * treated as loop lag and discounted from the elapsed time. A real hang (a loop that
 * keeps ticking on time but a subscription that never settles) still expires after
 * `timeoutMs` of un-stalled time.
 */

export const DEFAULT_DEADLINE_CHECK_INTERVAL_MS = 250;
// Timer jitter on a healthy loop is a few milliseconds. Anything beyond this is a stall.
export const DEFAULT_DEADLINE_LAG_THRESHOLD_MS = 100;

export interface LagAwareDeadlineOptions {
  timeoutMs: number;
  onExpire: (stats: LagAwareDeadlineStats) => void;
  checkIntervalMs?: number;
  lagThresholdMs?: number;
  /** Monotonic clock in milliseconds. Defaults to `performance.now`. */
  now?: () => number;
}

export interface LagAwareDeadlineStats {
  /** Wall time since the deadline started. */
  elapsedMs: number;
  /** Portion of `elapsedMs` attributed to event-loop stalls and not counted. */
  discountedLagMs: number;
}

export interface LagAwareDeadline {
  cancel(): void;
  stats(): LagAwareDeadlineStats;
}

export function startLagAwareDeadline(options: LagAwareDeadlineOptions): LagAwareDeadline {
  const checkIntervalMs = options.checkIntervalMs ?? DEFAULT_DEADLINE_CHECK_INTERVAL_MS;
  const lagThresholdMs = options.lagThresholdMs ?? DEFAULT_DEADLINE_LAG_THRESHOLD_MS;
  const now = options.now ?? (() => performance.now());
  const startedAt = now();
  let lastTickAt = startedAt;
  let lastDelayMs = 0;
  let discountedLagMs = 0;
  let timer: NodeJS.Timeout | null = null;
  let finished = false;

  const stats = (): LagAwareDeadlineStats => ({
    elapsedMs: now() - startedAt,
    discountedLagMs,
  });

  const schedule = (): void => {
    const remainingMs = options.timeoutMs - (lastTickAt - startedAt - discountedLagMs);
    lastDelayMs = Math.max(1, Math.min(checkIntervalMs, remainingMs));
    timer = setTimeout(tick, lastDelayMs);
  };

  const tick = (): void => {
    timer = null;
    if (finished) return;
    const tickAt = now();
    const lagMs = tickAt - lastTickAt - lastDelayMs;
    if (lagMs > lagThresholdMs) {
      discountedLagMs += lagMs;
    }
    lastTickAt = tickAt;
    if (tickAt - startedAt - discountedLagMs >= options.timeoutMs) {
      finished = true;
      options.onExpire(stats());
      return;
    }
    schedule();
  };

  schedule();

  return {
    cancel() {
      finished = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
    stats,
  };
}
