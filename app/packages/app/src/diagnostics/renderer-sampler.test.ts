import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createSampleRing,
  recordPushEvent,
  rendererDiagnosticsEnabled,
  startRendererSampler,
  topPushRates,
  type RendererSample,
} from "./renderer-sampler";

afterEach(() => vi.useRealTimers());

describe("sample ring", () => {
  it("keeps only the newest samples", () => {
    const ring = createSampleRing<number>(3);
    for (let i = 1; i <= 5; i += 1) ring.push(i);
    expect(ring.snapshot()).toEqual([3, 4, 5]);
  });
});

describe("push rates", () => {
  it("reports the busiest event types per second and drops the long tail", () => {
    const counts = new Map(Array.from({ length: 10 }, (_, i) => [`type.${i}`, (i + 1) * 5]));
    const rates = topPushRates(counts, 5);
    expect(Object.keys(rates)).toHaveLength(6);
    expect(rates["type.9"]).toBe(10);
    expect(rates["type.0"]).toBeUndefined();
  });
});

describe("sampler", () => {
  it("emits heap, long-task and push-rate samples on its interval and then stops", () => {
    vi.useFakeTimers();
    let clock = 1_000_000;
    let onTask: (ms: number) => void = () => {};
    const sent: RendererSample[] = [];
    const stop = startRendererSampler({
      send: (sample) => sent.push(sample),
      intervalMs: 5_000,
      env: {
        now: () => clock,
        heap: () => ({ used: 300 * 1048576, limit: 2048 * 1048576 }),
        observeLongTasks: (cb) => {
          onTask = cb;
          return () => {};
        },
      },
    });
    for (let i = 0; i < 50; i += 1) recordPushEvent("providers_snapshot_update");
    onTask(120);
    onTask(400);
    clock += 5_000;
    vi.advanceTimersByTime(5_000);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      heapUsedMb: 300,
      heapLimitMb: 2048,
      longTasks: 2,
      longTaskMaxMs: 400,
      pushPerSec: { providers_snapshot_update: 10 },
    });
    // Counters reset between samples.
    clock += 5_000;
    vi.advanceTimersByTime(5_000);
    expect(sent[1]).toMatchObject({ longTasks: 0, pushPerSec: {} });
    stop();
    vi.advanceTimersByTime(20_000);
    expect(sent).toHaveLength(2);
  });

  it("has an off switch", () => {
    expect(rendererDiagnosticsEnabled({ getItem: () => "off" })).toBe(false);
    expect(rendererDiagnosticsEnabled({ getItem: () => null })).toBe(true);
  });
});
