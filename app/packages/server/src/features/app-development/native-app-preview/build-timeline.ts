import {
  NativeBuildTimelineSchema,
  type NativeBuildTimeline,
  type NativeBuildStep,
  type NativeBuildStepReason,
} from "@getpaseo/protocol/native-preview-control";

export interface NativeBuildStepEvent {
  step: NativeBuildStep;
  phase: "started" | "succeeded" | "failed" | "skipped" | "cancelled";
  reason?: NativeBuildStepReason;
}
export interface NativeBuildTimelineOptions {
  signal: AbortSignal;
  authorize(): boolean;
  clock?: { wallNow(): number; monotonicNow(): number };
  changed(snapshot: NativeBuildTimeline): void;
  previous?: NativeBuildTimeline["current"];
}
export interface NativeBuildTimelineRecorder {
  begin(attemptId: string, context?: { targetId?: string; revision?: number }): void;
  step(event: NativeBuildStepEvent): void;
  finish(outcome: "succeeded" | "failed" | "cancelled"): void;
  snapshot(): NativeBuildTimeline;
  dispose(): void;
}

/** Records actual host spans; no phase reconstruction from client polling. */
export function createNativeBuildTimeline(
  options: NativeBuildTimelineOptions,
): NativeBuildTimelineRecorder {
  const clock = options.clock ?? { wallNow: Date.now, monotonicNow: () => performance.now() };
  let value: NativeBuildTimeline = {
    sequence: 0,
    truncated: false,
    ...(options.previous ? { previous: structuredClone(options.previous) } : {}),
  };
  let disposed = false;
  let stepSequence = 0;
  const starts = new Map<number, number>();
  const allowed = () => {
    try {
      return !disposed && !options.signal.aborted && options.authorize();
    } catch {
      return false;
    }
  };
  const wall = () => Math.max(0, Math.round(clock.wallNow()));
  const snapshot = () => structuredClone(value);
  const publish = () => {
    if (!allowed()) return;
    value.sequence++;
    try {
      options.changed(snapshot());
    } catch {
      /* An observer cannot change a build outcome. */
    }
  };
  const finish: NativeBuildTimelineRecorder["finish"] = (outcome) => {
    if (!allowed() || !value.current || value.current.outcome !== "running") return;
    const at = wall();
    for (const span of value.current.steps) {
      if (span.status !== "running") continue;
      span.status = outcome;
      span.finishedAt = at;
      span.observedAt = at;
      const start = starts.get(span.sequence);
      if (start !== undefined)
        span.durationMs = Math.max(0, Math.round(clock.monotonicNow() - start));
    }
    starts.clear();
    value.current.outcome = outcome;
    value.current.finishedAt = at;
    publish();
  };
  return {
    begin(id, context) {
      if (!allowed()) return;
      if (!/^[A-Za-z0-9_.:-]{1,160}$/u.test(id)) throw new Error("NATIVE_TIMELINE_INVALID");
      if (value.current?.outcome === "running") finish("cancelled");
      const previous = value.current ?? value.previous;
      value = {
        sequence: value.sequence,
        truncated: false,
        ...(previous ? { previous } : {}),
        current: { id, ...context, startedAt: wall(), outcome: "running", steps: [] },
      };
      starts.clear();
      publish();
    },
    step(event) {
      if (!allowed() || !value.current || value.current.outcome !== "running") return;
      const at = wall();
      const current = value.current;
      let span = current.steps.findLast(
        (entry) => entry.step === event.step && entry.status === "running",
      );
      const before = span ? structuredClone(span) : undefined;
      if (event.phase === "started" && span) return;
      if (!span) {
        if (current.steps.length >= 32) {
          value.truncated = true;
          publish();
          return;
        }
        span = {
          sequence: ++stepSequence,
          step: event.step,
          status: event.phase === "started" ? "running" : event.phase,
          observedAt: at,
        };
        current.steps.push(span);
      }
      span.observedAt = at;
      if (event.reason) span.reason = event.reason;
      if (event.phase === "started") {
        span.startedAt = at;
        starts.set(span.sequence, clock.monotonicNow());
      } else {
        span.status = event.phase;
        span.finishedAt = at;
        const start = starts.get(span.sequence);
        if (start !== undefined)
          span.durationMs = Math.max(0, Math.round(clock.monotonicNow() - start));
        starts.delete(span.sequence);
      }
      if (!NativeBuildTimelineSchema.safeParse(value).success) {
        if (before) Object.assign(span, before);
        else current.steps.pop();
        starts.delete(span.sequence);
        value.truncated = true;
      }
      publish();
    },
    finish,
    snapshot,
    dispose() {
      disposed = true;
      starts.clear();
      value = { sequence: value.sequence, truncated: false };
    },
  };
}
