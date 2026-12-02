/** Serializes bridge replacement so an old stop cannot retire a new host. */
export function createStreamRelayReporterLifecycle(retryDelayMs = 10_000) {
  let pending: Promise<void> = Promise.resolve();

  return {
    start(
      create: () => Promise<{ stop(): Promise<void> }>,
      onError: (error: unknown) => void,
    ): () => void {
      let disposed = false;
      let stop: (() => Promise<void>) | null = null;
      let retryTimer: ReturnType<typeof setTimeout> | null = null;
      const attempt = async () => {
        if (disposed) return;
        try {
          const handle = await create();
          if (disposed) {
            await handle.stop();
          } else {
            stop = handle.stop;
          }
        } catch (error) {
          try {
            onError(error);
          } catch {
            // A diagnostic callback must not break the serialized lifecycle.
          }
          if (!disposed) {
            retryTimer = setTimeout(
              () => {
                retryTimer = null;
                pending = pending.then(attempt);
              },
              Math.max(1, retryDelayMs),
            );
          }
        }
      };
      pending = pending.then(attempt);

      return () => {
        disposed = true;
        if (retryTimer) clearTimeout(retryTimer);
        if (!stop) return;
        const release = stop;
        stop = null;
        pending = pending.then(release).catch(onError);
      };
    },
  };
}
