import { getAccountBridge, getAccountSessionGeneration } from "../runtime";
import { createDiscoveryPollEnvironment } from "../discovery-poll-environment";
import type { DiscoveryPollEnvironment } from "../discovery-polling";
import { subscribeAccountSession } from "../session-events";

/**
 * Account status is local IPC, but it wakes every signed-in client. Sixty seconds
 * plus foreground, sign-in/sign-out and session events keeps the badge truthful
 * without a five-second app-wide timer (ADR 0190).
 */
export const ACCOUNT_STATUS_POLL_INTERVAL_MS = 60_000;

type Status = Awaited<ReturnType<NonNullable<ReturnType<typeof getAccountBridge>>["request"]>>;

export interface AccountStatusPollerPorts {
  environment: DiscoveryPollEnvironment;
  request(): Promise<Status | undefined>;
  generation(): number;
  subscribeSession(listener: () => void): () => void;
}

/**
 * One owner for the device account-status poll. Every root watcher asks the same bridge the same
 * question, so they share one timer and one in-flight request. The timer runs only while someone
 * subscribes and the window is foreground; foreground, sign-in and sign-out ticks immediately.
 */
export function createAccountStatusPoller(ports: AccountStatusPollerPorts) {
  const listeners = new Set<() => void>();
  let inflight: { generation: number; promise: Promise<Status | undefined> } | null = null;
  let cancelTimer: (() => void) | undefined;
  let stopWake: (() => void) | undefined;
  let stopSession: (() => void) | undefined;

  const notify = () => {
    for (const listener of Array.from(listeners)) {
      try {
        listener();
      } catch {
        // One subscriber must not stop the others from observing the tick.
      }
    }
  };
  const arm = () => {
    cancelTimer?.();
    cancelTimer = undefined;
    if (listeners.size === 0 || !ports.environment.isForeground()) return;
    cancelTimer = ports.environment.schedule(() => {
      cancelTimer = undefined;
      notify();
      arm();
    }, ACCOUNT_STATUS_POLL_INTERVAL_MS);
  };
  const wake = () => {
    if (listeners.size === 0 || !ports.environment.isForeground()) return;
    notify();
    arm();
  };
  const stop = () => {
    cancelTimer?.();
    cancelTimer = undefined;
    stopWake?.();
    stopSession?.();
    stopWake = stopSession = undefined;
  };

  return {
    /** Concurrent callers in one account generation share a request; a new generation never reuses it. */
    request(): Promise<Status | undefined> {
      const generation = ports.generation();
      if (inflight?.generation === generation) return inflight.promise;
      const promise = ports.request().finally(() => {
        if (inflight?.promise === promise) inflight = null;
      });
      inflight = { generation, promise };
      return promise;
    },
    /** The listener is a tick: read through request() and apply the result to your own state. */
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      if (listeners.size === 1) {
        stopWake = ports.environment.subscribeWake(wake);
        stopSession = ports.subscribeSession(wake);
        arm();
      }
      return () => {
        if (!listeners.delete(listener) || listeners.size > 0) return;
        stop();
      };
    },
  };
}

let shared: ReturnType<typeof createAccountStatusPoller> | undefined;
function poller() {
  shared ??= createAccountStatusPoller({
    environment: createDiscoveryPollEnvironment(),
    request: async () => getAccountBridge()?.request({ action: "status" }),
    generation: getAccountSessionGeneration,
    subscribeSession: (listener) => subscribeAccountSession(listener),
  });
  return shared;
}
export const requestAccountStatus = () => poller().request();
export const subscribeAccountStatusTicks = (listener: () => void) => poller().subscribe(listener);
