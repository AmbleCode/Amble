import type { ProviderPoolResponse } from "@getpaseo/protocol/credential-pool";

type PoolPayload = ProviderPoolResponse["payload"];

export const MIN_POLL_SECONDS = 3;
const DEFAULT_POLL_SECONDS = 5;

export function pollDelayMs(intervalSeconds: number | undefined): number {
  const seconds =
    typeof intervalSeconds === "number" && Number.isFinite(intervalSeconds)
      ? intervalSeconds
      : DEFAULT_POLL_SECONDS;
  return Math.max(MIN_POLL_SECONDS, seconds) * 1000;
}

export function isExpiredDiagnostic(diagnostic: string | undefined): boolean {
  return diagnostic !== undefined && /expired|timed out|no longer valid/i.test(diagnostic);
}

export interface DevicePollerTimers {
  set: (callback: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

const REAL_TIMERS: DevicePollerTimers = {
  set: (callback, ms) => setTimeout(callback, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface DevicePollerOptions {
  flowId: string;
  intervalSeconds?: number;
  /** Resolves with the response, or null when the request itself failed. */
  finish: (flowId: string) => Promise<PoolPayload | null>;
  onAdded: (payload: PoolPayload) => void;
  onFailed: (diagnostic: string | null, expired: boolean) => void;
  timers?: DevicePollerTimers;
}

export interface DevicePoller {
  start: () => void;
  stop: () => void;
  isRunning: () => boolean;
}

/**
 * Polls `login-finish` for a device sign-in. One request at a time: the next timer is set only
 * after the previous answer, and `stop()` clears the timer and ignores an answer in flight, so
 * closing the sheet can never leave a timer or a late result behind.
 */
export function createDevicePoller(options: DevicePollerOptions): DevicePoller {
  const timers = options.timers ?? REAL_TIMERS;
  const delay = pollDelayMs(options.intervalSeconds);
  let handle: unknown = null;
  let running = false;

  const tick = async (): Promise<void> => {
    handle = null;
    if (!running) return;
    const payload = await options.finish(options.flowId);
    if (!running) return;
    if (!payload) {
      running = false;
      options.onFailed(null, false);
      return;
    }
    if (payload.loginStatus === "added") {
      running = false;
      options.onAdded(payload);
      return;
    }
    if (payload.diagnostic) {
      running = false;
      options.onFailed(payload.diagnostic, isExpiredDiagnostic(payload.diagnostic));
      return;
    }
    handle = timers.set(() => void tick(), delay);
  };

  return {
    start: () => {
      if (running) return;
      running = true;
      handle = timers.set(() => void tick(), delay);
    },
    stop: () => {
      running = false;
      if (handle !== null) timers.clear(handle);
      handle = null;
    },
    isRunning: () => running,
  };
}
