import type { BotCloudDesktopPort, BotDesktopStatus } from "./cloud-desktop-model";

export interface CloudDesktopCycleEvents {
  onStatus(status: BotDesktopStatus): void;
  onFrame(frame: string | null): void;
  onError(code: string | null): void;
}

export const CLOUD_DESKTOP_UNAVAILABLE = "SONG_COMPUTER_DESKTOP_UNAVAILABLE";

/**
 * One request cycle for one Bot's cloud desktop on one computer; the single poller (there is no
 * second one). `ensure` runs exactly once, then status is read on every interval until stopped.
 *
 * - A failed or timed-out `ensure` is not terminal. The host may have finished starting the
 *   machine after the client gave up waiting (starting waits on the provider for up to 90 s), so
 *   the loop still reads the real state and reports it. This was the stuck "Starting" bug.
 * - Every response is fenced: once `stop` runs (hidden panel, another Bot, another computer,
 *   unmount) nothing it was waiting for is delivered and nothing further is scheduled.
 * - A successful read clears the earlier error; a desktop that is no longer running clears its
 *   frame, so a stale picture is never shown under a different state.
 */
export function startCloudDesktopCycle(
  port: BotCloudDesktopPort,
  events: CloudDesktopCycleEvents,
  options: { intervalMs: number },
): () => void {
  let live = true;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const read = async () => {
    try {
      const next = await port.status();
      if (!live) return;
      events.onStatus(next);
      events.onError(null);
      if (next.state === "running") {
        const preview = await port.preview();
        if (!live) return;
        events.onFrame(preview?.dataBase64 ?? null);
      } else {
        events.onFrame(null);
      }
    } catch {
      if (live) events.onError(CLOUD_DESKTOP_UNAVAILABLE);
    }
  };

  const loop = async () => {
    await read();
    if (live) timer = setTimeout(() => void loop(), options.intervalMs);
  };

  void (async () => {
    try {
      const first = await port.ensure();
      if (!live) return;
      events.onStatus(first);
      events.onError(null);
    } catch {
      if (!live) return;
      events.onError(CLOUD_DESKTOP_UNAVAILABLE);
    }
    await loop();
  })();

  return () => {
    live = false;
    if (timer) clearTimeout(timer);
  };
}
