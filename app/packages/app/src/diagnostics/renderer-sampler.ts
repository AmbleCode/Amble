// Lightweight renderer health sampler. A frozen renderer cannot answer a request, so it
// pushes a tiny sample to the desktop main process every few seconds; main keeps the
// latest few and writes them to crash.log when the window turns unresponsive or dies.
// Samples hold numbers and protocol event-type names only: no content, ids or paths.

export interface RendererSample {
  /** Seconds since the Unix epoch. */
  t: number;
  heapUsedMb: number;
  heapLimitMb: number;
  longTasks: number;
  longTaskMaxMs: number;
  /** Push events received per second over the interval, by event type (top few). */
  pushPerSec: Record<string, number>;
}

export const SAMPLE_INTERVAL_MS = 5_000;
export const MAX_PUSH_TYPES = 6;
export const DISABLE_KEY = "amble.rendererDiagnostics";

const pushCounts = new Map<string, number>();

/** Count a push event. Cheap enough for the hot path: one map increment. */
export function recordPushEvent(type: string): void {
  // The sampler clears this every interval; where it never runs, stay bounded.
  if (!pushCounts.has(type) && pushCounts.size >= 64) return;
  pushCounts.set(type, (pushCounts.get(type) ?? 0) + 1);
}

export function createSampleRing<T>(capacity: number) {
  const items: T[] = [];
  return {
    push(item: T) {
      items.push(item);
      if (items.length > capacity) items.shift();
    },
    snapshot: (): T[] => items.slice(),
  };
}

export function topPushRates(
  counts: ReadonlyMap<string, number>,
  seconds: number,
): Record<string, number> {
  const rates: Record<string, number> = {};
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_PUSH_TYPES);
  for (const [type, count] of top) rates[type] = Math.round((count / seconds) * 10) / 10;
  return rates;
}

interface SamplerEnvironment {
  now(): number;
  heap(): { used: number; limit: number } | null;
  observeLongTasks(onTask: (durationMs: number) => void): () => void;
}

function browserEnvironment(): SamplerEnvironment {
  return {
    now: () => Date.now(),
    heap: () => {
      const memory = (
        performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }
      ).memory;
      return memory ? { used: memory.usedJSHeapSize, limit: memory.jsHeapSizeLimit } : null;
    },
    observeLongTasks: (onTask) => {
      if (typeof PerformanceObserver === "undefined") return () => {};
      try {
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) onTask(entry.duration);
        });
        observer.observe({ entryTypes: ["longtask"] });
        return () => observer.disconnect();
      } catch {
        return () => {};
      }
    },
  };
}

export function rendererDiagnosticsEnabled(storage?: Pick<Storage, "getItem"> | null): boolean {
  try {
    return (storage ?? globalThis.localStorage)?.getItem(DISABLE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function startRendererSampler(options: {
  send: (sample: RendererSample) => void;
  intervalMs?: number;
  env?: SamplerEnvironment;
}): () => void {
  const env = options.env ?? browserEnvironment();
  const intervalMs = options.intervalMs ?? SAMPLE_INTERVAL_MS;
  let longTasks = 0;
  let longTaskMaxMs = 0;
  const stopObserving = env.observeLongTasks((duration) => {
    longTasks += 1;
    if (duration > longTaskMaxMs) longTaskMaxMs = duration;
  });
  let last = env.now();
  pushCounts.clear();
  const timer = setInterval(() => {
    const at = env.now();
    const seconds = Math.max((at - last) / 1000, 0.001);
    last = at;
    const heap = env.heap();
    const sample: RendererSample = {
      t: Math.floor(at / 1000),
      heapUsedMb: heap ? Math.round(heap.used / 1048576) : 0,
      heapLimitMb: heap ? Math.round(heap.limit / 1048576) : 0,
      longTasks,
      longTaskMaxMs: Math.round(longTaskMaxMs),
      pushPerSec: topPushRates(pushCounts, seconds),
    };
    longTasks = 0;
    longTaskMaxMs = 0;
    pushCounts.clear();
    try {
      options.send(sample);
    } catch {
      /* Diagnostics must never disturb the app. */
    }
  }, intervalMs);
  return () => {
    clearInterval(timer);
    stopObserving();
  };
}
