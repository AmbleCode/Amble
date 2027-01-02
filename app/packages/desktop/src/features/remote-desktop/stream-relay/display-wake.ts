import { spawn } from "node:child_process";
import type { StreamCapturePipeline } from "./engine.js";

/** Turns the display on and keeps it on; returns the release. */
export type WakeDisplay = () => () => void;

/**
 * A locked Mac usually has its display off, which leaves nothing to capture. `caffeinate -u` turns
 * it on and `-d` holds it on; `-w` ends the assertion if this app dies first.
 */
export const wakeMacDisplay: WakeDisplay = () => {
  const child = spawn("/usr/bin/caffeinate", ["-d", "-u", "-w", String(process.pid)], {
    stdio: "ignore",
  });
  // Without the helper the session still opens; only the wake is lost.
  child.on("error", () => undefined);
  return () => void child.kill();
};

/** Holds the display on for each screen session the owner consented to run while locked. */
export function wakeForLockedSessions(
  pipeline: StreamCapturePipeline,
  isScreen: (sourceId: string) => boolean,
  wake: WakeDisplay,
): StreamCapturePipeline {
  return {
    supportsLiveBitrate: (sourceId) => pipeline.supportsLiveBitrate?.(sourceId) === true,
    start: async (request) => {
      if (!request.allowLockedDesktop || !isScreen(request.sourceId))
        return pipeline.start(request);
      const release = wake();
      try {
        const handle = await pipeline.start({
          ...request,
          onEnded: (reason) => {
            release();
            request.onEnded(reason);
          },
        });
        const stop = handle.stop.bind(handle);
        handle.stop = () => {
          release();
          return stop();
        };
        return handle;
      } catch (error) {
        release();
        throw error;
      }
    },
  };
}
