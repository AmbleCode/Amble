/**
 * DEBUG-ONLY. Counts the remote-model paths suspected of a renderer retry storm
 * and logs one summary line per window to the console, which the desktop shell
 * forwards to main.log. It records event names and counts only: no host ids,
 * model names, prompts or paths. Remove once the renderer out-of-memory crash
 * (render-process-gone, reason "oom") is closed.
 */
const WINDOW_MS = 5_000;
const LOG_THRESHOLD = 25;

const counts = new Map<string, number>();
let timer: ReturnType<typeof setInterval> | null = null;
let windowStartedAt = 0;

function flush(): void {
  const elapsed = Date.now() - windowStartedAt;
  windowStartedAt = Date.now();
  const entries = [...counts].filter(([, value]) => value >= LOG_THRESHOLD);
  counts.clear();
  if (entries.length === 0) return;
  const summary = entries.map(([name, value]) => `${name}=${value}`).join(" ");
  const heap = (globalThis.performance as { memory?: { usedJSHeapSize?: number } } | undefined)
    ?.memory?.usedJSHeapSize;
  console.warn(
    `[remote-models-debug] window=${elapsed}ms ${summary}` +
      (typeof heap === "number" ? ` heapMiB=${Math.round(heap / 1048576)}` : ""),
  );
}

export function countRemoteModelEvent(name: string): void {
  counts.set(name, (counts.get(name) ?? 0) + 1);
  if (timer) return;
  windowStartedAt = Date.now();
  timer = setInterval(flush, WINDOW_MS);
}
