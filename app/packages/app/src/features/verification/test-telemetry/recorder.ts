import {
  MAX_SESSION_MS,
  parseTestObservation,
  type DiagnosticOutcome,
  type TestObservation,
} from "./schema";

export const TEST_TELEMETRY_LIMITS = {
  records: 2000,
  bytes: 512 * 1024,
  recordBytes: 1024,
  durationMs: MAX_SESSION_MS,
} as const;
const ENVELOPE_RESERVE = 1024;
const increment = (value: number) => Math.min(Number.MAX_SAFE_INTEGER, value + 1);
export type StopReason = "user" | "time-limit" | "owner-closed" | "observer-failed";
export interface TestSessionSnapshot {
  status: "off" | "recording" | "stopped" | "disposed";
  session: number;
  records: number;
  manual: number;
  automatic: number;
  dropped: number;
  invalid: number;
  clockFaults: number;
  observerFaults: number;
  stopReason: StopReason | null;
}
type Entry = TestObservation & { sequence: number; atMs: number };
export interface RecorderEnvironment {
  now(): number;
  schedule(callback: () => void, delayMs: number): () => void;
  limits?: { records?: number; bytes?: number; durationMs?: number };
}

/** One local lifetime. Creation/off mode installs no listeners or timers and retains no inputs. */
export function createTestTelemetryRecorder(environment: RecorderEnvironment) {
  const limits = {
    records: bounded(environment.limits?.records, TEST_TELEMETRY_LIMITS.records, 1),
    bytes: bounded(environment.limits?.bytes, TEST_TELEMETRY_LIMITS.bytes, ENVELOPE_RESERVE + 256),
    durationMs: bounded(environment.limits?.durationMs, MAX_SESSION_MS, 1),
  };
  let state: TestSessionSnapshot = empty();
  let records: Entry[] = [];
  let bytes = 0;
  let generation = 0;
  let startedAt = 0;
  let lastNow = 0;
  let endedMs = 0;
  let cancelTimer: (() => void) | undefined;
  let nextOperation = 0;
  const operations = new Map<number, number>();
  const listeners = new Set<() => void>();
  const publish = () => {
    state = { ...state, records: records.length };
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        /* Observation listeners cannot affect product work. */
      }
    }
  };
  const time = () => {
    try {
      const value = environment.now();
      if (Number.isFinite(value) && value >= lastNow) {
        lastNow = value;
        return value;
      }
    } catch {
      /* No raw error is retained. */
    }
    state = { ...state, clockFaults: increment(state.clockFaults) };
    return lastNow;
  };
  const elapsed = () => Math.min(limits.durationMs, Math.max(0, time() - startedAt));
  const cancel = () => {
    const pending = cancelTimer;
    cancelTimer = undefined;
    try {
      pending?.();
    } catch {
      state = { ...state, observerFaults: increment(state.observerFaults) };
    }
  };
  const append = (input: unknown): boolean => {
    if (state.status !== "recording") return false;
    const atMs = elapsed();
    if (atMs >= limits.durationMs) {
      stop("time-limit");
      return false;
    }
    return appendAt(input, atMs);
  };
  const appendAt = (input: unknown, atMs: number): boolean => {
    const observation = parseTestObservation(input);
    if (!observation) {
      state = { ...state, invalid: increment(state.invalid) };
      publish();
      return false;
    }
    return retain(observation, atMs);
  };
  const retain = (observation: TestObservation, atMs: number) => {
    const entry: Entry = { ...observation, sequence: records.length + 1, atMs };
    // This strict schema contains only ASCII enums/keys and finite numbers: JSON length is UTF-8 bytes.
    const size = JSON.stringify(entry).length;
    if (
      size > TEST_TELEMETRY_LIMITS.recordBytes ||
      records.length >= limits.records ||
      bytes + size + 1 > limits.bytes - ENVELOPE_RESERVE
    ) {
      state = { ...state, dropped: increment(state.dropped) };
      publish();
      return false;
    }
    records.push(entry);
    bytes += size + 1;
    state = {
      ...state,
      [observation.kind === "manual" ? "manual" : "automatic"]:
        state[observation.kind === "manual" ? "manual" : "automatic"] + 1,
    };
    publish();
    return true;
  };
  function stop(reason: StopReason = "user") {
    if (state.status !== "recording") return;
    const safeReason = ["user", "time-limit", "owner-closed", "observer-failed"].includes(reason)
      ? reason
      : "observer-failed";
    if (safeReason !== reason) state = { ...state, invalid: increment(state.invalid) };
    endedMs = elapsed();
    const pending = [...operations.values()];
    operations.clear();
    state = { ...state, status: "stopped", stopReason: safeReason as StopReason };
    generation++;
    cancel();
    for (const start of pending)
      retain(
        {
          kind: "diagnostics",
          feature: "PERF-01",
          outcome: "unknown",
          durationMs: Math.max(0, endedMs - start),
        },
        endedMs,
      );
    publish();
  }
  const clear = () => {
    if (state.status === "disposed") return;
    stop("owner-closed");
    generation++;
    records = [];
    bytes = 0;
    endedMs = 0;
    state = { ...empty(), session: state.session };
    publish();
  };
  return {
    getSnapshot: () => Object.freeze(state),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start() {
      if (state.status === "disposed" || state.status === "recording") return false;
      const session = increment(state.session);
      clear();
      generation++;
      lastNow = 0;
      startedAt = time();
      state = { ...state, status: "recording", session };
      const current = generation;
      try {
        const cleanup = environment.schedule(() => {
          if (current === generation) stop("time-limit");
        }, limits.durationMs);
        if (current === generation && state.status === "recording") cancelTimer = cleanup;
        else cleanup();
      } catch {
        state = { ...state, observerFaults: increment(state.observerFaults) };
        stop("observer-failed");
      }
      publish();
      return state.status === "recording";
    },
    stop,
    clear,
    record: append,
    observer() {
      const current = generation;
      return (input: unknown) => current === generation && append(input);
    },
    beginDiagnostics() {
      if (state.status !== "recording") return (_outcome: DiagnosticOutcome) => {};
      const current = generation;
      if (operations.size >= 32) {
        state = { ...state, dropped: increment(state.dropped) };
        publish();
        return (_outcome: DiagnosticOutcome) => {};
      }
      const id = ++nextOperation;
      operations.set(id, elapsed());
      return (outcome: DiagnosticOutcome) => {
        if (current !== generation || state.status !== "recording") return;
        const start = operations.get(id);
        if (start === undefined) return;
        const atMs = elapsed();
        // Keep this operation pending until deadline settlement can retain its unknown outcome.
        if (atMs >= limits.durationMs) {
          stop("time-limit");
          return;
        }
        operations.delete(id);
        appendAt(
          {
            kind: "diagnostics",
            feature: "PERF-01",
            outcome,
            durationMs: Math.max(0, atMs - start),
          },
          atMs,
        );
      };
    },
    exportReport(): string | null {
      if (state.status === "off" || state.status === "disposed") return null;
      const elapsedMs = state.status === "recording" ? elapsed() : endedMs;
      if (state.status === "recording" && elapsedMs >= limits.durationMs) stop("time-limit");
      const text = JSON.stringify({
        kind: "amble-local-test-session",
        schemaVersion: 1,
        ...state,
        elapsedMs,
        incomplete:
          state.dropped > 0 ||
          state.invalid > 0 ||
          state.clockFaults > 0 ||
          state.observerFaults > 0,
        observations: records,
      });
      return text.length <= limits.bytes ? text : null;
    },
    dispose() {
      if (state.status === "disposed") return;
      clear();
      state = { ...empty(), status: "disposed" };
      generation++;
      publish();
      listeners.clear();
    },
  };
}

export type TestTelemetryRecorder = ReturnType<typeof createTestTelemetryRecorder>;
function empty(): TestSessionSnapshot {
  return {
    status: "off",
    session: 0,
    records: 0,
    manual: 0,
    automatic: 0,
    dropped: 0,
    invalid: 0,
    clockFaults: 0,
    observerFaults: 0,
    stopReason: null,
  };
}
function bounded(value: number | undefined, maximum: number, minimum: number): number {
  return value !== undefined && Number.isSafeInteger(value) && value >= minimum && value <= maximum
    ? value
    : maximum;
}
