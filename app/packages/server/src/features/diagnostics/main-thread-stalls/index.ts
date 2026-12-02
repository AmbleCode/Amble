import { stat } from "node:fs/promises";
import { PerformanceObserver } from "node:perf_hooks";

/**
 * Log-only stall detection for the daemon. Two signals, both cheap:
 *
 * - `main_thread_stall`: a short interval fired late, so synchronous work, GC or the OS held the
 *   event loop. `cpuMs` near `stallMs` means the daemon was computing; near zero means it was
 *   waiting on blocking I/O or was not scheduled.
 * - `fs_probe_slow`: one `stat` at a time. A long wait with a small `loopStallMs` means the
 *   libuv worker pool or the disk was busy, which delays every asynchronous file check.
 *
 * Both name the request types that were running. Labels are message types only; request values
 * are never recorded.
 */

const FINISHED_HISTORY = 8;
const ACTIVE_LABELS_LOGGED = 8;
const FS_PROBE_EVERY_MS = 1_000;

interface FinishedEntry {
  label: string;
  at: number;
}

export interface MainThreadActivitySnapshot {
  active: Record<string, number>;
  finished: string[];
}

/** Counts in-flight work by label and remembers the last few that finished. */
export class MainThreadActivity {
  private readonly active = new Map<string, number>();
  private readonly finished: FinishedEntry[] = [];

  constructor(private readonly now: () => number = () => performance.now()) {}

  begin(label: string): () => void {
    this.active.set(label, (this.active.get(label) ?? 0) + 1);
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      const count = (this.active.get(label) ?? 1) - 1;
      if (count > 0) this.active.set(label, count);
      else this.active.delete(label);
      this.finished.push({ label, at: this.now() });
      if (this.finished.length > FINISHED_HISTORY) this.finished.shift();
    };
  }

  /** Active labels, and labels that finished at or after `since`. */
  snapshot(since: number): MainThreadActivitySnapshot {
    const active = [...this.active.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, ACTIVE_LABELS_LOGGED);
    return {
      active: Object.fromEntries(active),
      finished: this.finished.filter((entry) => entry.at >= since).map((entry) => entry.label),
    };
  }
}

interface StallTimers {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

export interface MainThreadStallMonitorOptions {
  logger: { warn(fields: Record<string, unknown>, msg: string): void };
  activity: MainThreadActivity;
  /** How late a tick, or how slow a file probe, must be before it is logged. */
  thresholdMs?: number;
  intervalMs?: number;
  now?: () => number;
  timers?: StallTimers;
  /** Process CPU time so far, in milliseconds. */
  cpuMs?: () => number;
  /** One asynchronous file operation; `null` turns the probe off. */
  probeFs?: (() => Promise<unknown>) | null;
  /** Attribute garbage-collection time inside a stall. */
  observeGc?: boolean;
}

export interface MainThreadStallMonitor {
  stop(): void;
}

const defaultTimers: StallTimers = {
  setInterval(fn, ms) {
    const handle = setInterval(fn, ms);
    handle.unref?.();
    return handle;
  },
  clearInterval(handle) {
    clearInterval(handle as ReturnType<typeof setInterval>);
  },
};

function processCpuMs(): number {
  const { user, system } = process.cpuUsage();
  return (user + system) / 1_000;
}

export function startMainThreadStallMonitor(
  options: MainThreadStallMonitorOptions,
): MainThreadStallMonitor {
  const intervalMs = options.intervalMs ?? 100;
  const thresholdMs = options.thresholdMs ?? 500;
  const now = options.now ?? (() => performance.now());
  const timers = options.timers ?? defaultTimers;
  const cpuMs = options.cpuMs ?? processCpuMs;
  const probeFs = options.probeFs === undefined ? () => stat(process.execPath) : options.probeFs;

  const gcEntries: { start: number; duration: number }[] = [];
  let gcObserver: PerformanceObserver | undefined;
  if (options.observeGc !== false) {
    try {
      gcObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          gcEntries.push({ start: entry.startTime, duration: entry.duration });
          if (gcEntries.length > 64) gcEntries.shift();
        }
      });
      gcObserver.observe({ entryTypes: ["gc"] });
    } catch {
      gcObserver = undefined;
    }
  }

  let stopped = false;
  let last = now();
  let lastCpu = cpuMs();
  /** Total stall time seen so far, so a probe can tell how much of its wait was a blocked loop. */
  let stalledMs = 0;
  let probing = false;
  let lastProbeAt = last;

  function reportStall(lateMs: number, windowStart: number, usedCpuMs: number): void {
    const snapshot = options.activity.snapshot(windowStart);
    const gcMs = gcEntries
      .filter((entry) => entry.start >= windowStart)
      .reduce((sum, entry) => sum + entry.duration, 0);
    options.logger.warn(
      {
        stallMs: Math.round(lateMs),
        cpuMs: Math.round(usedCpuMs),
        activeRequests: snapshot.active,
        finishedDuringStall: snapshot.finished,
        ...(gcObserver ? { gcMs: Math.round(gcMs) } : {}),
      },
      "main_thread_stall",
    );
  }

  function probe(run: () => Promise<unknown>): void {
    probing = true;
    const startedAt = now();
    const stalledAtStart = stalledMs;
    lastProbeAt = startedAt;
    const settle = (): void => {
      probing = false;
      if (stopped) return;
      const waitMs = now() - startedAt;
      if (waitMs < thresholdMs) return;
      const snapshot = options.activity.snapshot(startedAt);
      options.logger.warn(
        {
          waitMs: Math.round(waitMs),
          loopStallMs: Math.round(stalledMs - stalledAtStart),
          activeRequests: snapshot.active,
          finishedDuringStall: snapshot.finished,
        },
        "fs_probe_slow",
      );
    };
    // The answer does not matter, only how long it took.
    void run().then(settle, settle);
  }

  const handle = timers.setInterval(() => {
    try {
      const at = now();
      const lateMs = at - last - intervalMs;
      const windowStart = last;
      last = at;
      const cpu = cpuMs();
      const usedCpuMs = cpu - lastCpu;
      lastCpu = cpu;
      if (lateMs >= thresholdMs) {
        stalledMs += lateMs;
        reportStall(lateMs, windowStart, usedCpuMs);
      }
      if (probeFs && !probing && at - lastProbeAt >= FS_PROBE_EVERY_MS) probe(probeFs);
    } catch {
      // Diagnostics never affect the daemon.
    }
  }, intervalMs);

  return {
    stop() {
      stopped = true;
      timers.clearInterval(handle);
      gcObserver?.disconnect();
    },
  };
}
