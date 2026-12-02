import { expect, test, vi } from "vitest";
import {
  IDLE_RUNTIME_RELEASE_MS,
  IdleRuntimeMemoryPressure,
  MEMORY_PRESSURE_IDLE_MS,
  type HostMemorySnapshot,
} from "./index.js";

function harness() {
  let at = 0;
  let memory: HostMemorySnapshot | null = { availableBytes: 10, totalBytes: 100 };
  const read = vi.fn(() => memory);
  const policy = new IdleRuntimeMemoryPressure(read, () => at);
  return {
    policy,
    read,
    sample: (time: number, next = memory) => {
      at = time;
      memory = next;
      return policy.minimumIdleMs();
    },
  };
}

test("shortens inactivity only after two minutes of timely low-memory samples", () => {
  const h = harness();
  expect(h.sample(0)).toBe(IDLE_RUNTIME_RELEASE_MS);
  expect(h.sample(60_000)).toBe(IDLE_RUNTIME_RELEASE_MS);
  expect(h.sample(119_999)).toBe(IDLE_RUNTIME_RELEASE_MS);
  expect(h.sample(120_000)).toBe(MEMORY_PRESSURE_IDLE_MS);
});

test("a transient dip or a long observation gap does not establish sustained pressure", () => {
  const h = harness();
  h.sample(0);
  expect(h.sample(60_000, { availableBytes: 16, totalBytes: 100 })).toBe(IDLE_RUNTIME_RELEASE_MS);
  h.sample(120_000, { availableBytes: 10, totalBytes: 100 });
  expect(h.sample(240_001)).toBe(IDLE_RUNTIME_RELEASE_MS);
  expect(h.sample(300_001)).toBe(IDLE_RUNTIME_RELEASE_MS);
  expect(h.sample(360_001)).toBe(MEMORY_PRESSURE_IDLE_MS);
});

test("recovery hysteresis prevents oscillation and restores the normal warm period", () => {
  const h = harness();
  h.sample(0);
  h.sample(60_000);
  h.sample(120_000);
  expect(h.sample(180_000, { availableBytes: 17, totalBytes: 100 })).toBe(MEMORY_PRESSURE_IDLE_MS);
  expect(h.sample(240_000, { availableBytes: 20, totalBytes: 100 })).toBe(IDLE_RUNTIME_RELEASE_MS);
  expect(h.sample(300_000, { availableBytes: 10, totalBytes: 100 })).toBe(IDLE_RUNTIME_RELEASE_MS);
});

test("fifteen percent available is not a low-memory sample", () => {
  const h = harness();
  const memory = { availableBytes: 15, totalBytes: 100 };
  h.sample(0, memory);
  h.sample(60_000);
  expect(h.sample(120_000)).toBe(IDLE_RUNTIME_RELEASE_MS);
});

test.each([
  null,
  { availableBytes: Number.NaN, totalBytes: 100 },
  { availableBytes: 0, totalBytes: 0 },
  { availableBytes: -1, totalBytes: 100 },
  { availableBytes: 101, totalBytes: 100 },
  { availableBytes: 10, totalBytes: Number.POSITIVE_INFINITY },
])("unavailable or invalid memory readings reset pressure: %j", (invalid) => {
  const h = harness();
  h.sample(0);
  h.sample(60_000);
  h.sample(120_000);
  expect(h.sample(180_000, invalid)).toBe(IDLE_RUNTIME_RELEASE_MS);
  expect(h.sample(240_000, { availableBytes: 10, totalBytes: 100 })).toBe(IDLE_RUNTIME_RELEASE_MS);
});

test("a failing host sampler retains normal inactivity and requires fresh pressure proof", () => {
  const h = harness();
  h.sample(0);
  h.sample(60_000);
  h.sample(120_000);
  h.read.mockImplementationOnce(() => {
    throw new Error("sample unavailable");
  });
  expect(h.sample(180_000)).toBe(IDLE_RUNTIME_RELEASE_MS);
  expect(h.sample(240_000)).toBe(IDLE_RUNTIME_RELEASE_MS);
});

test("clock reversal and invalid clocks cannot retain a pressure decision", () => {
  const h = harness();
  h.sample(0);
  h.sample(60_000);
  h.sample(120_000);
  expect(h.sample(119_000)).toBe(IDLE_RUNTIME_RELEASE_MS);
  expect(h.sample(Number.NaN)).toBe(IDLE_RUNTIME_RELEASE_MS);
});
