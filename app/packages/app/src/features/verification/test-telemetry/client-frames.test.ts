import { expect, test } from "vitest";
import { observeClientFrames, type ClientFrameEnvironment } from "./client-frames";
import type { TestObservation } from "./schema";

function fixture() {
  let next = 0;
  let visible = true;
  let changed = () => {};
  const callbacks = new Map<number, (at: number) => void>();
  let subscriptions = 0;
  const environment: ClientFrameEnvironment = {
    request(callback) {
      callbacks.set(++next, callback);
      return next;
    },
    cancel(id) {
      callbacks.delete(id);
    },
    visible: () => visible,
    subscribeVisibility(callback) {
      changed = callback;
      subscriptions++;
      return () => {
        subscriptions--;
      };
    },
  };
  const tick = (at: number) => {
    const [id, callback] = callbacks.entries().next().value!;
    callbacks.delete(id);
    callback(at);
  };
  return {
    environment,
    callbacks,
    tick,
    subscriptions: () => subscriptions,
    hide: () => {
      visible = false;
      changed();
    },
    show: () => {
      visible = true;
      changed();
    },
  };
}

test("captures visible JS scheduling gaps including long stalls with no native FPS or pass claim", () => {
  const f = fixture();
  const records: TestObservation[] = [];
  const close = observeClientFrames(f.environment, (input) => records.push(input));
  f.tick(0);
  f.tick(16);
  f.tick(32);
  f.tick(5032);
  expect(records).toEqual([
    {
      kind: "client-frame",
      feature: "PERF-01",
      samples: 3,
      meanGapMs: 1677.33,
      maxGapMs: 5000,
      slowGaps: 1,
      excludedGaps: 0,
    },
  ]);
  close();
  expect(f.callbacks.size).toBe(0);
  expect(f.subscriptions()).toBe(0);
});

test("hidden/resumed/closed owners rebase timing and retire canceled callbacks", () => {
  const f = fixture();
  const records: TestObservation[] = [];
  const close = observeClientFrames(f.environment, (input) => records.push(input));
  f.tick(0);
  f.tick(16);
  const retired = [...f.callbacks.values()][0]!;
  f.hide();
  expect(f.callbacks.size).toBe(0);
  expect(records).toHaveLength(1);
  f.show();
  retired(100_000);
  expect(f.callbacks.size).toBe(1);
  f.tick(100_000);
  f.tick(100_016);
  f.hide();
  expect(records.at(-1)).toMatchObject({ samples: 1, meanGapMs: 16, maxGapMs: 16 });
  close();
  f.show();
  expect(f.callbacks.size).toBe(0);
  expect(f.subscriptions()).toBe(0);
});

test("recording callback failure cannot break the frame source and unavailable request is explicit", () => {
  const f = fixture();
  const close = observeClientFrames(f.environment, () => {
    throw new Error("private");
  });
  f.tick(0);
  expect(() => f.tick(5000)).not.toThrow();
  close();
  const records: TestObservation[] = [];
  const other = fixture();
  const cleanup = observeClientFrames(
    {
      ...other.environment,
      request: () => {
        throw new Error("private");
      },
    },
    (input) => records.push(input),
  );
  expect(records).toEqual([
    {
      kind: "availability",
      feature: "PERF-01",
      source: "client-frame",
      availability: "unavailable",
    },
  ]);
  cleanup();
  expect(other.subscriptions()).toBe(0);
});

test("windows with only excluded gaps remain explicit without inventing measured samples", () => {
  const f = fixture();
  const records: TestObservation[] = [];
  const close = observeClientFrames(f.environment, (input) => records.push(input));
  f.tick(0);
  f.tick(60_001);
  expect(records).toEqual([
    {
      kind: "client-frame",
      feature: "PERF-01",
      samples: 0,
      meanGapMs: 0,
      maxGapMs: 0,
      slowGaps: 0,
      excludedGaps: 1,
    },
  ]);
  close();
});
