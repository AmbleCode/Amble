import type { ConnectedBuildWatchEvent } from "@getpaseo/protocol/connected-build";

export interface SourceWatchHandle {
  acknowledge(sequence: number): Promise<void>;
  close(): Promise<void>;
}
export function connectedAutoCode(error: unknown): string {
  return error instanceof Error && /^CONNECTED_BUILD_[A-Z_]+$/u.test(error.message)
    ? error.message
    : "CONNECTED_BUILD_UNAVAILABLE";
}
/** One transfer and one dirty watermark; filesystem events are hints, never source truth. */
export function createConnectedAutoUpdate(options: {
  sync(): Promise<boolean>;
  status(state: "off" | "starting" | "watching" | "paused", code?: string): void;
}) {
  let generation = 0;
  let handle: SourceWatchHandle | undefined;
  const openings = new Set<Promise<SourceWatchHandle>>();
  let dirty = 0;
  let running: Promise<void> | undefined;
  let enabled = false;
  async function stop(paused = false, code?: string) {
    enabled = false;
    generation++;
    dirty = 0;
    const previous = handle;
    handle = undefined;
    options.status(paused ? "paused" : "off", code);
    if (previous) {
      try {
        await previous.close();
      } catch {
        options.status("paused", "CONNECTED_BUILD_UNAVAILABLE");
      }
    }
  }
  function drain() {
    if (!enabled || !handle || running || !dirty) return;
    const own = generation;
    const watermark = dirty;
    dirty = 0;
    running = (async () => {
      try {
        if (!(await options.sync())) {
          if (own === generation) await stop(true);
          return;
        }
        if (own === generation && enabled) await handle?.acknowledge(watermark);
      } catch {
        if (own === generation) await stop(true, "CONNECTED_BUILD_UNAVAILABLE");
      }
    })().finally(() => {
      running = undefined;
      if (own === generation) drain();
    });
  }
  return {
    async start(
      open: (
        listener: (event: ConnectedBuildWatchEvent["payload"]) => void,
      ) => Promise<SourceWatchHandle>,
    ) {
      await stop();
      enabled = true;
      const own = ++generation;
      options.status("starting");
      const starting = open((event) => {
        if (!enabled || own !== generation) return;
        if (event.state === "paused") {
          void stop(true, event.code);
          return;
        }
        dirty = Math.max(dirty, event.sequence);
        drain();
      });
      openings.add(starting);
      try {
        const next = await starting;
        if (own !== generation || !enabled) {
          await next.close();
          return;
        }
        handle = next;
        options.status("watching");
        drain();
      } catch (error) {
        if (own === generation) await stop(true, connectedAutoCode(error));
      } finally {
        openings.delete(starting);
      }
    },
    stop,
    settle: () => running ?? Promise.resolve(),
    async close() {
      await stop();
      await Promise.allSettled([...openings].map(async (opening) => (await opening).close()));
      await running;
    },
  };
}
