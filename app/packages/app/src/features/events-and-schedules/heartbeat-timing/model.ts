/** Timing fields a host sends on a heartbeat background-work item; older hosts send neither. */
export interface HeartbeatTimingFields {
  nextRunAt?: string;
  runInProgress?: boolean;
}

export type HeartbeatNextRun =
  | { state: "running" }
  | { state: "due" }
  | { state: "next"; remainingMs: number };

/**
 * What to say about a heartbeat's next run. Null when the host gave no usable time, so the row
 * shows only name and elapsed rather than an invented countdown.
 */
export function heartbeatNextRun(
  item: HeartbeatTimingFields,
  now: number,
): HeartbeatNextRun | null {
  if (item.runInProgress === true) return { state: "running" };
  if (!item.nextRunAt) return null;
  const at = Date.parse(item.nextRunAt);
  if (!Number.isFinite(at)) return null;
  const remainingSeconds = Math.ceil((at - now) / 1000);
  if (remainingSeconds <= 0) return { state: "due" };
  return { state: "next", remainingMs: remainingSeconds * 1000 };
}
