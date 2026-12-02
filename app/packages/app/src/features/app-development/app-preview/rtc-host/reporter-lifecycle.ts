/** Serializes host replacement so an old cleanup cannot stop a new RTC owner. */
export function createPreviewRtcReporterLifecycle(retryDelayMs = 10_000) {
  let pending: Promise<void> = Promise.resolve();
  return {
    start(
      create: (onStopped: () => void) => Promise<{ stop(): Promise<void> }>,
      onError: (error: unknown) => void,
    ): () => void {
      let disposed = false;
      let stop: (() => Promise<void>) | null = null;
      let retry: ReturnType<typeof setTimeout> | null = null;
      const scheduleRetry = () => {
        if (disposed || retry) return;
        retry = setTimeout(
          () => {
            retry = null;
            pending = pending.then(attempt);
          },
          Math.max(1, retryDelayMs),
        );
      };
      const attempt = async () => {
        if (disposed) return;
        try {
          const handle = await create(() => {
            stop = null;
            scheduleRetry();
          });
          if (disposed) await handle.stop();
          else stop = handle.stop;
        } catch (error) {
          try {
            onError(error);
          } catch {
            /* Diagnostics cannot break retries. */
          }
          scheduleRetry();
        }
      };
      pending = pending.then(attempt);
      return () => {
        disposed = true;
        if (retry) clearTimeout(retry);
        if (stop) {
          const release = stop;
          stop = null;
          pending = pending.then(release).catch(onError);
        }
      };
    },
  };
}
