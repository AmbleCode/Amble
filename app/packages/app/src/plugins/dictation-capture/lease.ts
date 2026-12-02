export interface CaptureOperations {
  admit(): () => boolean;
  start(): Promise<void>;
  stop(): Promise<void>;
  emit(pcm: string): void;
  error(): void;
  interrupted?(): void;
}

/** A stopped installation or retired host cannot retain a live microphone lease. */
export function createCaptureLease(operations: CaptureOperations) {
  let admitted: (() => boolean) | null = null;
  let pending: Promise<void> | null = null;
  let nativePending: Promise<void> | null = null;
  let stopping: Promise<void> | null = null;
  let closed = false;
  const denied = () => new Error("DICTATION_CAPTURE_UNAVAILABLE");
  function retire(notify = false) {
    const wasAdmitted = admitted !== null;
    admitted = null;
    if (notify && wasAdmitted) operations.interrupted?.();
    const starting = nativePending;
    stopping ??= (async () => {
      await starting?.catch(() => undefined);
      await operations.stop();
    })().finally(() => {
      stopping = null;
    });
    return stopping;
  }
  return {
    async start() {
      if (closed) throw denied();
      await stopping;
      if (closed) throw denied();
      if (pending) return pending;
      if (admitted?.()) return;
      let guard: () => boolean;
      try {
        guard = operations.admit();
      } catch {
        throw denied();
      }
      if (!guard()) throw denied();
      admitted = guard;
      nativePending = Promise.resolve().then(() => {
        if (closed || admitted !== guard || !guard()) throw denied();
        return operations.start();
      });
      const native = nativePending;
      pending = (async () => {
        try {
          await native;
          if (closed || admitted !== guard || !guard()) {
            admitted = null;
            await operations.stop();
            throw denied();
          }
        } catch {
          admitted = null;
          await operations.stop().catch(() => undefined);
          throw denied();
        } finally {
          pending = null;
          nativePending = null;
        }
      })();
      return pending;
    },
    async stop() {
      if (!admitted && !pending) return;
      const guard = admitted;
      await pending?.catch(() => undefined);
      // Explicit Stop retains the valid final segment emitted by the recorder.
      try {
        await operations.stop();
      } finally {
        if (admitted === guard) admitted = null;
      }
    },
    segment(pcm: string) {
      if (!admitted?.() || closed) {
        void retire(true).catch(() => undefined);
        return;
      }
      if (
        !pcm.length ||
        pcm.length > 192 * 1024 ||
        pcm.length % 4 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(pcm)
      ) {
        operations.error();
        void retire().catch(() => undefined);
        return;
      }
      operations.emit(pcm);
    },
    refresh() {
      if (admitted && !admitted()) void retire(true).catch(() => undefined);
    },
    retire,
    async dispose() {
      closed = true;
      await retire();
    },
  };
}
