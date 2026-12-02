import type { RecorderEnvironment } from "./recorder";

/** Deterministic owning-clock fixture; no real timers or product processes. */
export function testClock(limits?: RecorderEnvironment["limits"]) {
  let now = 10;
  const timers = new Set<() => void>();
  const environment: RecorderEnvironment = {
    now: () => now,
    limits,
    schedule(callback) {
      timers.add(callback);
      return () => {
        timers.delete(callback);
      };
    },
  };
  return {
    environment,
    timers,
    set: (value: number) => {
      now = value;
    },
    advance: (value: number) => {
      now += value;
    },
  };
}
