import type { TestObservation } from "./schema";

export interface ClientFrameEnvironment {
  request(callback: (timestamp: number) => void): number;
  cancel(id: number): void;
  visible(): boolean;
  subscribeVisibility(changed: () => void): () => void;
}

/** JS callback gaps only: neither native presented frames nor end-to-end input latency. */
export function observeClientFrames(
  environment: ClientFrameEnvironment,
  record: (input: TestObservation) => unknown,
): () => void {
  let disposed = false;
  let frame: number | undefined;
  let generation = 0;
  let previous: number | null = null;
  let windowStart: number | null = null;
  let samples = 0;
  let total = 0;
  let maximum = 0;
  let slow = 0;
  let excluded = 0;
  let unsubscribe = () => {};
  const safeRecord = (input: TestObservation) => {
    try {
      record(input);
    } catch {
      /* Never affect rendering. */
    }
  };
  const detach = () => {
    const cleanup = unsubscribe;
    unsubscribe = () => {};
    try {
      cleanup();
    } catch {
      /* No raw platform error leaves this owner. */
    }
  };
  const flush = () => {
    if (samples || excluded)
      safeRecord({
        kind: "client-frame",
        feature: "PERF-01",
        samples,
        meanGapMs: samples ? Math.round((total / samples) * 100) / 100 : 0,
        maxGapMs: Math.round(maximum * 100) / 100,
        slowGaps: slow,
        excludedGaps: excluded,
      });
    samples = 0;
    total = 0;
    maximum = 0;
    slow = 0;
    excluded = 0;
  };
  const cancel = () => {
    generation++;
    const id = frame;
    frame = undefined;
    if (id !== undefined) {
      try {
        environment.cancel(id);
      } catch {
        /* Owned callback is also fenced below. */
      }
    }
  };
  const failed = () => {
    if (disposed) return;
    disposed = true;
    cancel();
    detach();
    safeRecord({
      kind: "availability",
      feature: "PERF-01",
      source: "client-frame",
      availability: "unavailable",
    });
  };
  const visible = () => {
    try {
      return environment.visible();
    } catch {
      failed();
      return false;
    }
  };
  const schedule = () => {
    if (disposed || frame !== undefined || !visible()) return;
    const current = generation;
    try {
      frame = environment.request((timestamp) => {
        if (current === generation) {
          try {
            tick(timestamp);
          } catch {
            failed();
          }
        }
      });
    } catch {
      failed();
    }
  };
  function tick(timestamp: number) {
    frame = undefined;
    if (disposed || !visible()) return;
    if (!Number.isFinite(timestamp) || timestamp < 0) {
      excluded = Math.min(100_000, excluded + 1);
      previous = null;
      windowStart = null;
      schedule();
      return;
    }
    if (windowStart === null) windowStart = timestamp;
    if (previous !== null) {
      const gap = timestamp - previous;
      if (gap > 0 && gap <= 60_000) {
        samples++;
        total += gap;
        maximum = Math.max(maximum, gap);
        if (gap >= 25) slow++;
      } else excluded = Math.min(100_000, excluded + 1);
    }
    previous = timestamp;
    if (timestamp - windowStart >= 5000 || samples >= 100_000) {
      flush();
      windowStart = timestamp;
    }
    schedule();
  }
  const visibilityChanged = () => {
    if (disposed) return;
    cancel();
    flush();
    previous = null;
    windowStart = null;
    schedule();
  };
  try {
    unsubscribe = environment.subscribeVisibility(visibilityChanged);
    if (disposed) detach();
    else schedule();
  } catch {
    failed();
  }
  return () => {
    if (disposed) {
      detach();
      return;
    }
    disposed = true;
    cancel();
    // No final callback is emitted after the capture lifetime ends.
    detach();
    previous = null;
    windowStart = null;
  };
}
