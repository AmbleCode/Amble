interface Dependencies {
  refresh(): Promise<unknown>;
  nextDelayMs(): number;
}

/** One completion-scheduled timer per host; slow requests never create a polling queue. */
export function startAccountBackgroundRefresh(deps: Dependencies) {
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let failed = false;
  const reschedule = () => {
    clearTimeout(timer);
    if (closed || running) return;
    const next = deps.nextDelayMs();
    const delay = Number.isFinite(next) ? Math.max(failed ? 60_000 : 1000, next) : 5 * 60_000;
    timer = setTimeout(() => void run(), delay);
    timer.unref();
  };
  const run = async () => {
    if (closed || running) return;
    running = true;
    try {
      await deps.refresh();
      failed = false;
    } catch {
      failed = true;
      // Account/lease owners report failures and retain their bounded retry deadlines.
    } finally {
      running = false;
      reschedule();
    }
  };
  void run();
  return {
    reschedule,
    close() {
      closed = true;
      clearTimeout(timer);
    },
  };
}
