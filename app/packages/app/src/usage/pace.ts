// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// The even-use marker is adapted from themattvision/paseo-usage-pace (MIT, Copyright (c) 2026
// Matteo Zampieri), shared/pace.ts at f7ad1e5; see legal/third-party-notices.txt.
import { usedPercent } from "./model";
import type { UsageWindow } from "./types";

type UsagePace =
  | { kind: "unknown" }
  | { kind: "reached" }
  | { kind: "runsOut"; at: string }
  | { kind: "onTrack" | "tight" };

/** Estimate from the window's average pace as of the reading. The clock only expires the estimate. */
export function usagePace(window: UsageWindow, observedAt: string | null, now: number): UsagePace {
  if (observedAt === null) return { kind: "unknown" };
  const reset = Date.parse(window.resetsAt ?? "");
  if (reset <= now) return { kind: "unknown" };

  const used = usedPercent(window);
  if (used != null && used >= 100) return { kind: "reached" };

  const supplied = window.runsOutAt;
  const suppliedAt = Date.parse(supplied ?? "");
  if (supplied && Number.isFinite(suppliedAt) && (!Number.isFinite(reset) || suppliedAt < reset)) {
    return { kind: "runsOut", at: supplied };
  }

  const duration = (window.durationSeconds ?? 0) * 1_000;
  const sampled = Date.parse(observedAt);
  const elapsed = sampled - (reset - duration);
  // Wait for an initial sample without holding back multi-day forecasts for several hours.
  const minimumElapsed = Math.max(60_000, Math.min(duration * 0.01, 3_600_000));
  if (
    used == null ||
    !Number.isFinite(used) ||
    used < 0 ||
    !Number.isFinite(elapsed) ||
    sampled >= reset ||
    elapsed < minimumElapsed
  ) {
    return { kind: "unknown" };
  }

  const projectedAtReset = (used / elapsed) * duration;
  if (projectedAtReset > 100) {
    const runsOut = sampled + ((100 - used) / used) * elapsed;
    return { kind: "runsOut", at: new Date(runsOut).toISOString() };
  }
  return { kind: projectedAtReset >= 90 ? "tight" : "onTrack" };
}

export interface UsagePaceMarker {
  /** Share of the window that has passed, 0 to 100: where even use would be by now. */
  elapsedPct: number;
  /** Used percent minus `elapsedPct`; positive means ahead of even use. */
  overPct: number;
}

/** Null without a current reading or a window with a known length and reset. */
export function usagePaceMarker(
  window: UsageWindow,
  observedAt: string | null,
  now: number,
): UsagePaceMarker | null {
  if (observedAt === null) return null;
  const used = usedPercent(window);
  const reset = Date.parse(window.resetsAt ?? "");
  const duration = (window.durationSeconds ?? 0) * 1_000;
  if (used == null || !Number.isFinite(used) || !Number.isFinite(reset)) return null;
  if (duration <= 0 || reset <= now) return null;
  const elapsedPct = Math.min(100, Math.max(0, ((duration - (reset - now)) / duration) * 100));
  return { elapsedPct, overPct: used - elapsedPct };
}

/** A window this close to empty is warned about whatever its pace. */
const LOW_REMAINING_PCT = 10;
/** A run-out forecast is worth interrupting for only once the window is this far used. */
const FORECAST_WARNING_USED_PCT = 50;

export type UsageLowLimit = { kind: "low"; remainingPct: number } | { kind: "runsOut"; at: string };

export function usageLowLimit(
  window: UsageWindow,
  observedAt: string | null,
  now: number,
): UsageLowLimit | null {
  const used = usedPercent(window);
  if (observedAt === null || used == null || !Number.isFinite(used)) return null;
  if (Date.parse(window.resetsAt ?? "") <= now) return null;
  const remainingPct = Math.max(0, Math.round(100 - used));
  if (remainingPct <= LOW_REMAINING_PCT) return { kind: "low", remainingPct };
  const pace = usagePace(window, observedAt, now);
  return pace.kind === "runsOut" && used >= FORECAST_WARNING_USED_PCT
    ? { kind: "runsOut", at: pace.at }
    : null;
}
