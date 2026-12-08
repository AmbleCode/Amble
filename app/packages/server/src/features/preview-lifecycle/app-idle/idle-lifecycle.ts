/** Host-owned inactivity clock for one Amble-owned app process. */
export const APP_IDLE_TIMEOUT_MS = 2 * 60 * 60_000;
export const APP_RELAY_IDLE_TIMEOUT_MS = 30 * 60_000;
export const APP_IDLE_WARNING_MS = 30_000;

export interface AppIdleState {
  deadlineAt: number;
  warningAt: number;
  warning: boolean;
  stopping: boolean;
  stoppedForIdle: boolean;
  stopFailed: boolean;
}

export interface AppIdleDependencies {
  now(): number;
  schedule(callback: () => void, delayMs: number): () => void;
  stop(): Promise<void>;
  changed(state: AppIdleState): void;
  enabled?: boolean;
  timeoutMs?: number;
  /** Recheck current authority and runtime immediately before the stop side effect. */
  canStop?(): boolean;
}

export function createAppIdleLifecycle(deps: AppIdleDependencies) {
  let state: AppIdleState | undefined;
  let cancel: (() => void) | undefined;
  let generation = 0;
  let closed = false;
  let enabled = deps.enabled ?? true;
  let stopStarted = false;
  let timeoutMs = deps.timeoutMs ?? APP_IDLE_TIMEOUT_MS;
  let lastActivityAt = deps.now();

  const publish = (next: AppIdleState) => {
    state = Object.freeze(next);
    deps.changed(state);
  };
  const schedule = () => {
    cancel?.();
    cancel = undefined;
    if (!enabled || !state || closed || state.stopping || state.stoppedForIdle || state.stopFailed)
      return;
    const current = generation;
    const next = state.warning ? state.deadlineAt : state.warningAt;
    cancel = deps.schedule(
      () => {
        if (closed || current !== generation || !enabled || !state) return;
        if (deps.now() < state.deadlineAt) {
          publish({ ...state, warning: true });
          schedule();
          return;
        }
        publish({ ...state, warning: true, stopping: true });
        cancel = undefined;
        void Promise.resolve()
          .then(() => {
            // The timer only queues a stop. Accepted input, disposal or replacement
            // before this microtask must cancel the effect itself.
            if (
              closed ||
              current !== generation ||
              !enabled ||
              !state ||
              (deps.canStop && !deps.canStop()) ||
              // The live owner check may change the route's period itself.
              current !== generation
            ) {
              if (!closed && current === generation) {
                enabled = false;
                state = undefined;
              }
              return;
            }
            stopStarted = true;
            return deps.stop();
          })
          .then(
            () => {
              if (closed || current !== generation || !enabled || !state) return;
              publish({ ...state, stopping: false, stoppedForIdle: true });
              return undefined;
            },
            () => {
              if (closed || current !== generation || !enabled || !state) return;
              stopStarted = false;
              // Retain the process and surface a real cleanup failure. A later explicit
              // stop or restart may retry; do not silently claim that it stopped.
              publish({ ...state, stopping: false, stopFailed: true });
              return undefined;
            },
          );
      },
      Math.max(0, next - deps.now()),
    );
  };
  const reset = (recordActivity = true) => {
    if (closed || stopStarted || state?.stoppedForIdle) return false;
    if (recordActivity) lastActivityAt = deps.now();
    if (!enabled) return true;
    generation++;
    const deadlineAt = lastActivityAt + timeoutMs;
    publish({
      deadlineAt,
      warningAt: deadlineAt - APP_IDLE_WARNING_MS,
      warning: false,
      stopping: false,
      stoppedForIdle: false,
      stopFailed: false,
    });
    schedule();
    return true;
  };
  return {
    snapshot: () => state,
    stopCommitted: () => stopStarted,
    /** Route changes adjust the period from the last input, never from this observation. */
    setTimeoutMs(next: number): boolean {
      if (closed || stopStarted || state?.stoppedForIdle) return false;
      if (timeoutMs === next) return true;
      const previousActivityAt = state ? state.deadlineAt - timeoutMs : undefined;
      timeoutMs = next;
      generation++;
      if (state && previousActivityAt !== undefined) {
        const deadlineAt = previousActivityAt + timeoutMs;
        const warningAt = deadlineAt - APP_IDLE_WARNING_MS;
        publish({
          ...state,
          deadlineAt,
          warningAt,
          warning: deps.now() >= warningAt,
          stopping: false,
        });
        schedule();
      }
      return true;
    },
    setEnabled(next: boolean): boolean {
      if (closed || stopStarted || state?.stoppedForIdle) return false;
      if (enabled === next) return true;
      enabled = next;
      generation++;
      cancel?.();
      cancel = undefined;
      state = undefined;
      if (enabled) reset(false);
      return true;
    },
    start: () => reset(),
    /** Call only after accepted, authorized viewer input or explicit Keep running. */
    activity: () => reset(),
    dispose() {
      closed = true;
      generation++;
      cancel?.();
      cancel = undefined;
      state = undefined;
    },
  };
}
