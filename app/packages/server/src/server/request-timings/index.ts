export type RequestPhase =
  | "decode"
  | "auth"
  | "lookup"
  | "provider"
  | "saved_usage"
  | "pid_lock"
  | "prepare"
  | "run_start"
  | "serialize"
  | "delivery";

export function tracksRequestPhases(type: string): boolean {
  return (
    type === "usage.list_reports.request" ||
    type === "list_commands_request" ||
    type === "send_agent_message_request" ||
    type === "daemon.get_status.request"
  );
}

type PhaseObserver = ((phase: RequestPhase) => void) | { mark(phase: RequestPhase): void };

/** Diagnostics cannot prevent work, replace its error or add a second response. */
export function observeRequestPhase(
  observer: PhaseObserver | undefined,
  phase: RequestPhase,
): void {
  try {
    if (typeof observer === "function") observer(phase);
    else observer?.mark(phase);
  } catch {
    // Keep the request and its original failure independent of diagnostic observers.
  }
}

export function finishRequestTimings(
  timings: Pick<RequestTimings, "finish">,
  endedAt: number,
): Partial<Record<RequestPhase, number>> {
  try {
    return timings.finish(endedAt);
  } catch {
    return {};
  }
}

/** Request-owned, monotonic diagnostic data. Phase labels never contain request values. */
export class RequestTimings {
  private last: number | undefined;
  private readonly phases: Partial<Record<RequestPhase, number>> = {};
  private finished: Partial<Record<RequestPhase, number>> | undefined;
  constructor(
    private readonly now: () => number = () => performance.now(),
    startedAt?: number,
  ) {
    this.last = startedAt ?? this.readNow();
  }

  private readNow(): number | undefined {
    try {
      const value = this.now();
      return Number.isFinite(value) ? value : undefined;
    } catch {
      return undefined;
    }
  }

  mark(phase: RequestPhase, now?: number): void {
    try {
      if (this.finished) return;
      const endedAt = now ?? this.readNow();
      if (endedAt === undefined) return;
      if (this.last !== undefined)
        this.phases[phase] = (this.phases[phase] ?? 0) + Math.max(0, endedAt - this.last);
      this.last = endedAt;
    } catch {
      // Timing data is optional even when the clock or observer fails.
    }
  }

  finish(endedAt?: number): Partial<Record<RequestPhase, number>> {
    try {
      if (!this.finished) {
        this.mark("delivery", endedAt);
        this.finished = Object.fromEntries(
          Object.entries(this.phases).map(([key, ms]) => [key, Math.round(ms! * 1000) / 1000]),
        );
      }
      return { ...this.finished };
    } catch {
      return {};
    }
  }
}
