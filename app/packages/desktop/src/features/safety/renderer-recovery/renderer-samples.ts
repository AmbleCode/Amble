// Main-process side of the renderer health sampler. Samples arrive from a renderer that may
// later freeze, so they are validated field by field and kept in a small ring per window;
// the recovery owner flushes them into crash.log when that window stops responding.

export interface StoredSample {
  t: number;
  heapUsedMb: number;
  heapLimitMb: number;
  longTasks: number;
  longTaskMaxMs: number;
  pushPerSec: Record<string, number>;
}

const MAX_SAMPLES = 12;
const MAX_PUSH_TYPES = 6;
const EVENT_TYPE = /^[a-zA-Z0-9_.:-]{1,48}$/;

function bounded(value: unknown, max: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max
    ? Math.round(value * 10) / 10
    : null;
}

export function sanitizeSample(raw: unknown): StoredSample | null {
  if (typeof raw !== "object" || raw === null) return null;
  const input = raw as Record<string, unknown>;
  const t = bounded(input.t, 4_102_444_800);
  const heapUsedMb = bounded(input.heapUsedMb, 1_000_000);
  const heapLimitMb = bounded(input.heapLimitMb, 1_000_000);
  const longTasks = bounded(input.longTasks, 1_000_000);
  const longTaskMaxMs = bounded(input.longTaskMaxMs, 86_400_000);
  if (t === null || heapUsedMb === null || heapLimitMb === null) return null;
  if (longTasks === null || longTaskMaxMs === null) return null;
  const pushPerSec: Record<string, number> = {};
  if (typeof input.pushPerSec === "object" && input.pushPerSec !== null) {
    let seen = 0;
    for (const type in input.pushPerSec) {
      if (++seen > MAX_PUSH_TYPES) break;
      const value = bounded((input.pushPerSec as Record<string, unknown>)[type], 1_000_000);
      if (EVENT_TYPE.test(type) && value !== null) pushPerSec[type] = value;
    }
  }
  return { t, heapUsedMb, heapLimitMb, longTasks, longTaskMaxMs, pushPerSec };
}

export function createRendererSampleStore() {
  const byWindow = new Map<number, StoredSample[]>();
  return {
    accept(windowId: number, raw: unknown): boolean {
      const sample = sanitizeSample(raw);
      if (!sample) return false;
      const samples = byWindow.get(windowId) ?? [];
      samples.push(sample);
      if (samples.length > MAX_SAMPLES) samples.shift();
      byWindow.set(windowId, samples);
      return true;
    },
    read: (windowId: number): StoredSample[] => (byWindow.get(windowId) ?? []).slice(),
    drain(windowId: number): StoredSample[] {
      const samples = byWindow.get(windowId) ?? [];
      byWindow.delete(windowId);
      return samples;
    },
    forget(windowId: number) {
      byWindow.delete(windowId);
    },
  };
}
