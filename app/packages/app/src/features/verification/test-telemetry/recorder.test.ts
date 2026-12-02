import { describe, expect, test } from "vitest";
import { TEST_WORKFLOWS } from "./catalog";
import { createTestTelemetryRecorder, TEST_TELEMETRY_LIMITS } from "./recorder";
import { isTestTelemetryBuild, navigationDestination, parseTestObservation } from "./schema";
import { testClock } from "./testing";

const manual = { kind: "manual", feature: "NAV-01", case: "happy-path", outcome: "pass" } as const;
const navigation = { kind: "navigation", feature: "NAV-01", destination: "library" } as const;

test("off/start/stop/clear/dispose own timers and preserve immutable snapshots", () => {
  const clock = testClock();
  const recorder = createTestTelemetryRecorder(clock.environment);
  expect(recorder.record(manual)).toBe(false);
  expect(recorder.exportReport()).toBeNull();
  expect(clock.timers.size).toBe(0);
  expect(recorder.start()).toBe(true);
  expect(recorder.start()).toBe(false);
  expect(clock.timers.size).toBe(1);
  recorder.record(manual);
  const snapshot = recorder.getSnapshot();
  expect(Object.isFrozen(snapshot)).toBe(true);
  recorder.stop();
  expect(clock.timers.size).toBe(0);
  expect(snapshot.status).toBe("recording");
  expect(recorder.record(manual)).toBe(false);
  expect(JSON.parse(recorder.exportReport()!).observations).toHaveLength(1);
  recorder.clear();
  expect(recorder.exportReport()).toBeNull();
  recorder.start();
  recorder.dispose();
  expect(recorder.getSnapshot().status).toBe("disposed");
  expect(recorder.start()).toBe(false);
  expect(recorder.exportReport()).toBeNull();
  expect(clock.timers.size).toBe(0);
});

test("all fixed workflow families can receive manual judgments without automatic coverage", () => {
  const clock = testClock();
  const recorder = createTestTelemetryRecorder(clock.environment);
  recorder.start();
  expect(new Set(TEST_WORKFLOWS.map((item) => item.id)).size).toBe(63);
  for (const feature of TEST_WORKFLOWS)
    expect(recorder.record({ ...manual, feature: feature.id })).toBe(true);
  recorder.record(navigation);
  const report = JSON.parse(recorder.exportReport()!);
  expect(report.manual).toBe(63);
  expect(report.automatic).toBe(1);
  expect(
    report.observations.filter((item: { kind: string }) => item.kind === "manual"),
  ).toHaveLength(63);
  expect(report.observations.at(-1)).not.toHaveProperty("outcome");
  recorder.dispose();
});

test("monotonic durations, duplicate finish and retired callbacks cannot contaminate a later session", () => {
  const clock = testClock();
  const recorder = createTestTelemetryRecorder(clock.environment);
  recorder.start();
  const oldSource = recorder.observer();
  const finish = recorder.beginDiagnostics();
  clock.advance(35);
  finish("partial");
  finish("completed");
  const pending = recorder.beginDiagnostics();
  clock.advance(20);
  recorder.stop();
  let report = JSON.parse(recorder.exportReport()!);
  expect(report.observations.map((item: { outcome: string }) => item.outcome)).toEqual([
    "partial",
    "unknown",
  ]);
  expect(report.observations[0].durationMs).toBe(35);
  expect(report.observations[1].durationMs).toBe(20);
  recorder.start();
  expect(oldSource(navigation)).toBe(false);
  pending("completed");
  expect(recorder.getSnapshot().records).toBe(0);
  recorder.record(navigation);
  clock.set(-1);
  recorder.record(navigation);
  report = JSON.parse(recorder.exportReport()!);
  expect(report.incomplete).toBe(true);
  expect(report.clockFaults).toBeGreaterThan(0);
  expect(report.observations[1].atMs).toBeGreaterThanOrEqual(report.observations[0].atMs);
  recorder.dispose();
});

test("record/byte/time limits preserve truthful drop counts and bounded exports", () => {
  for (const limits of [{ records: 2 }, { bytes: 1280 }]) {
    const clock = testClock(limits);
    const recorder = createTestTelemetryRecorder(clock.environment);
    recorder.start();
    for (let index = 0; index < 100; index++) recorder.record(manual);
    const text = recorder.exportReport()!;
    const report = JSON.parse(text);
    expect(report.dropped).toBeGreaterThan(0);
    expect(report.incomplete).toBe(true);
    expect(report.records + report.dropped).toBe(100);
    expect(new TextEncoder().encode(text).byteLength).toBeLessThanOrEqual(
      limits.bytes ?? TEST_TELEMETRY_LIMITS.bytes,
    );
    recorder.dispose();
  }
  const clock = testClock({ durationMs: 50 });
  const recorder = createTestTelemetryRecorder(clock.environment);
  recorder.start();
  clock.advance(50);
  expect(recorder.record(manual)).toBe(false);
  expect(recorder.getSnapshot()).toMatchObject({ status: "stopped", stopReason: "time-limit" });
  expect(clock.timers.size).toBe(0);
  recorder.start();
  clock.advance(50);
  expect(JSON.parse(recorder.exportReport()!).status).toBe("stopped");
  recorder.dispose();
});

test("scheduler and subscriber failures stay inside telemetry and no raw errors enter export", () => {
  const clock = testClock();
  const recorder = createTestTelemetryRecorder({
    ...clock.environment,
    schedule: () => {
      throw new Error("PRIVATE_SENTINEL");
    },
  });
  recorder.subscribe(() => {
    throw new Error("PRIVATE_SENTINEL");
  });
  expect(() => recorder.start()).not.toThrow();
  expect(recorder.getSnapshot().stopReason).toBe("observer-failed");
  expect(recorder.exportReport()).not.toContain("PRIVATE_SENTINEL");
  recorder.dispose();
});

test.each([50, 75])(
  "a diagnostics finish at %i ms before timer dispatch settles once as unknown",
  (afterMs) => {
    const clock = testClock({ durationMs: 50 });
    const recorder = createTestTelemetryRecorder(clock.environment);
    recorder.start();
    const deadline = [...clock.timers][0]!;
    const finish = recorder.beginDiagnostics();
    clock.advance(afterMs);
    // Advancing the injected clock deliberately does not dispatch the deadline timer.
    finish("completed");
    finish("failed");
    deadline();
    const report = JSON.parse(recorder.exportReport()!);
    expect(report).toMatchObject({
      status: "stopped",
      stopReason: "time-limit",
      records: 1,
      dropped: 0,
      invalid: 0,
    });
    expect(report.observations).toEqual([
      {
        kind: "diagnostics",
        feature: "PERF-01",
        outcome: "unknown",
        durationMs: 50,
        sequence: 1,
        atMs: 50,
      },
    ]);
    expect(clock.timers.size).toBe(0);
    recorder.start();
    finish("completed");
    deadline();
    expect(recorder.getSnapshot()).toMatchObject({ status: "recording", records: 0 });
    recorder.stop();
    expect(JSON.parse(recorder.exportReport()!).observations).toEqual([]);
    recorder.dispose();
  },
);

test("deadline settlement still counts an unknown observation dropped by the record cap", () => {
  const clock = testClock({ durationMs: 50, records: 1 });
  const recorder = createTestTelemetryRecorder(clock.environment);
  recorder.start();
  recorder.record(manual);
  const finish = recorder.beginDiagnostics();
  clock.advance(50);
  finish("completed");
  finish("completed");
  const report = JSON.parse(recorder.exportReport()!);
  expect(report).toMatchObject({
    status: "stopped",
    stopReason: "time-limit",
    records: 1,
    dropped: 1,
    incomplete: true,
  });
  expect(report.observations).toHaveLength(1);
  expect(clock.timers.size).toBe(0);
  recorder.dispose();
});

test("pending observations are bounded and stopping capture never claims cancellation of product work", () => {
  const clock = testClock();
  const recorder = createTestTelemetryRecorder(clock.environment);
  recorder.start();
  const finishes = Array.from({ length: 33 }, () => recorder.beginDiagnostics());
  expect(recorder.getSnapshot().dropped).toBe(1);
  recorder.stop();
  for (const finish of finishes) finish("completed");
  const report = JSON.parse(recorder.exportReport()!);
  expect(report.observations).toHaveLength(32);
  expect(report.observations.every((item: { outcome: string }) => item.outcome === "unknown")).toBe(
    true,
  );
  expect(report.incomplete).toBe(true);
  recorder.dispose();
});

describe("content-free schema", () => {
  test("rejects every private field, symbol, accessor, prototype and unknown enum rather than redacting after retention", () => {
    const clock = testClock();
    const recorder = createTestTelemetryRecorder(clock.environment);
    recorder.start();
    const sentinel =
      "PRIVATE_SENTINEL: prompt source https://secret.test/?token=key C:\\private\\file agent account";
    for (const key of [
      "prompt",
      "source",
      "url",
      "token",
      "password",
      "path",
      "identity",
      "context",
      "message",
      "stack",
      "__proto__",
    ]) {
      expect(
        recorder.record(
          Object.defineProperty({ ...manual }, key, { value: sentinel, enumerable: true }),
        ),
      ).toBe(false);
    }
    expect(recorder.record({ ...manual, feature: sentinel })).toBe(false);
    expect(recorder.record({ ...manual, outcome: sentinel })).toBe(false);
    expect(recorder.record({ ...manual, [Symbol("secret")]: sentinel })).toBe(false);
    const getter = Object.defineProperty({ ...manual }, "outcome", {
      get() {
        throw new Error(sentinel);
      },
    });
    expect(recorder.record(getter)).toBe(false);
    expect(recorder.record(Object.create({ secret: sentinel }))).toBe(false);
    recorder.record(manual);
    recorder.stop(sentinel as "user");
    const text = recorder.exportReport()!;
    expect(text).not.toContain("PRIVATE_SENTINEL");
    expect(JSON.parse(text).observations).toHaveLength(1);
    expect(JSON.parse(text).invalid).toBeGreaterThan(0);
    recorder.dispose();
  });
  test("rejects invalid/partial and nonfinite numeric measurements and incoherent summaries", () => {
    const frame = {
      kind: "client-frame",
      feature: "PERF-01",
      samples: 3,
      meanGapMs: 16,
      maxGapMs: 20,
      slowGaps: 0,
      excludedGaps: 0,
    };
    expect(parseTestObservation(frame)).not.toBeNull();
    for (const value of [NaN, Infinity, -1, "16", null, 60_001])
      expect(parseTestObservation({ ...frame, maxGapMs: value })).toBeNull();
    expect(parseTestObservation({ ...frame, samples: 1.5 })).toBeNull();
    expect(parseTestObservation({ ...frame, slowGaps: 4 })).toBeNull();
    expect(parseTestObservation({ ...frame, meanGapMs: 30 })).toBeNull();
    expect(
      parseTestObservation({ ...frame, samples: 0, meanGapMs: 0, maxGapMs: 0, excludedGaps: 1 }),
    ).not.toBeNull();
    expect(parseTestObservation({ ...frame, samples: 0, meanGapMs: 0, maxGapMs: 0 })).toBeNull();
    expect(
      parseTestObservation({ ...frame, samples: 0, meanGapMs: 16, maxGapMs: 20, excludedGaps: 1 }),
    ).toBeNull();
    expect(
      parseTestObservation({ kind: "diagnostics", feature: "PERF-01", outcome: "completed" }),
    ).toBeNull();
  });
});

test("entry gate uses explicit dev/profile or exact private-test versions and classifies routes without identities", () => {
  for (const appVersion of [
    null,
    "0.1.7",
    "0.1.8",
    "0.1.8-testing",
    "0.1.8-test+secret",
    "0.1.8-test https://secret",
  ])
    expect(isTestTelemetryBuild({ development: false, profile: false, appVersion })).toBe(false);
  for (const appVersion of ["0.1.8-test", "0.1.8-test.2"])
    expect(isTestTelemetryBuild({ development: false, profile: false, appVersion })).toBe(true);
  expect(isTestTelemetryBuild({ development: true, profile: false, appVersion: "0.1.7" })).toBe(
    true,
  );
  expect(isTestTelemetryBuild({ development: false, profile: true, appVersion: null })).toBe(true);
  expect(navigationDestination("/h/PRIVATE/workspace/SECRET")).toBe("workspace");
  expect(navigationDestination("/h/settings/workspace/SECRET")).toBe("workspace");
  expect(navigationDestination("/h/PRIVATE/agent/SECRET")).toBe("workspace");
  expect(navigationDestination("/preview")).toBe("app-preview");
  expect(navigationDestination("/unknown/PRIVATE")).toBe("other");
});
