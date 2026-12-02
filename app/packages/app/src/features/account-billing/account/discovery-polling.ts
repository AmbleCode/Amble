export interface DiscoveryPollEnvironment {
  now(): number;
  schedule(callback: () => void, delayMs: number): () => void;
  isForeground(): boolean;
  subscribeWake(callback: () => void): () => void;
}

export const DISCOVERY_NORMAL_INTERVAL_MS = 5_000;
/**
 * The slow foreground baseline for app-wide discovery (ADR 0190). A signed-in
 * client still notices a new computer within a minute; a backgrounded client
 * stops reading entirely and resumes on focus, visibility or reconnect.
 */
export const DISCOVERY_BASELINE_INTERVAL_MS = 60_000;
const CONSTRAINED_INTERVAL_MS = 15_000;
const WARMUP_MS = 30_000;
const LATE_TIMER_MS = 250;
const PRESSURE_SAMPLES = 3;
const RECOVERY_SAMPLES = 3;

/** Adapt passive discovery to local scheduling pressure, not network response time. */
export interface DiscoveryPollOptions {
  /**
   * Steady-state interval, read before each timer is armed. A watcher with nothing to do can
   * back off; focus and visibility wakes still poll at once. Constrained devices never go
   * faster than the constrained rate.
   */
  intervalMs?: () => number;
}

export function startDiscoveryPolling(
  read: () => void,
  environment: DiscoveryPollEnvironment,
  options: DiscoveryPollOptions = {},
) {
  let disposed = false;
  let constrained = false;
  let lateSamples = 0;
  let timelySamples = 0;
  let warmupUntil = environment.now() + WARMUP_MS;
  let lastWake = -Infinity;
  let cancelTimer: (() => void) | undefined;

  const poll = () => {
    if (disposed) return;
    // A hidden or backgrounded client has nowhere to show the result. Stop the
    // timer and read again on the environment's wake event (focus, visibility,
    // reconnect, app resume). Sustained background polling was pure egress.
    if (!environment.isForeground()) return;
    read();
    if (!disposed) arm();
  };
  const arm = () => {
    cancelTimer?.();
    cancelTimer = undefined;
    if (!environment.isForeground()) return;
    const base = options.intervalMs?.() ?? DISCOVERY_NORMAL_INTERVAL_MS;
    const interval = constrained ? Math.max(base, CONSTRAINED_INTERVAL_MS) : base;
    const deadline = environment.now() + interval;
    cancelTimer = environment.schedule(() => {
      if (disposed) return;
      const now = environment.now();
      // OS timer throttling/suspension and cold startup are not compute-capacity evidence.
      if (!environment.isForeground() || now < warmupUntil) {
        lateSamples = 0;
        timelySamples = 0;
        // A hide that raced this timer leaves no timer; the wake path restarts it.
        if (!environment.isForeground()) return;
      } else if (now - deadline >= LATE_TIMER_MS) {
        timelySamples = 0;
        if (++lateSamples >= PRESSURE_SAMPLES) constrained = true;
      } else {
        lateSamples = 0;
        if (++timelySamples >= RECOVERY_SAMPLES) constrained = false;
      }
      poll();
    }, interval);
  };
  const unsubscribe = environment.subscribeWake(() => {
    if (disposed || !environment.isForeground()) return;
    const now = environment.now();
    // Focus and visibility can describe the same transition.
    if (now - lastWake < 100) return;
    lastWake = now;
    constrained = false;
    lateSamples = 0;
    timelySamples = 0;
    warmupUntil = now + WARMUP_MS;
    cancelTimer?.();
    poll();
  });
  poll();
  return () => {
    disposed = true;
    cancelTimer?.();
    unsubscribe();
  };
}
