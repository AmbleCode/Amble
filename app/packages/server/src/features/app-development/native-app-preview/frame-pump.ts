import { createHash } from "node:crypto";
import type { NativePreviewLease } from "../../mobile-viewer/client-preview/index.js";
import type { NativePreviewVideoChannelAdapter } from "./channel.js";
import type { NativeInteractionFrame } from "./interaction.js";

/** Screenshot source for a target-scoped video encoder. Owns the dedicated lease.
 * Awaited delivery supplies backpressure; no capture or frame queue runs ahead.
 * This does not improve adb/simctl screenshot throughput into native video.
 */
export function createNativePreviewFramePump(input: {
  adapter: NativePreviewVideoChannelAdapter;
  lease: NativePreviewLease;
  deliver(frame: NativeInteractionFrame, signal: AbortSignal): Promise<void>;
  intervalMs?: number;
}): { stop(): void; done: Promise<void> } {
  const { adapter, lease, deliver } = input;
  const requestedInterval = input.intervalMs ?? 100;
  const intervalMs = Number.isFinite(requestedInterval)
    ? Math.max(100, Math.min(5_000, requestedInterval))
    : 100;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wake: (() => void) | undefined;
  let closed = false;
  const stop = () => {
    if (closed) return;
    closed = true;
    controller.abort();
    if (timer) clearTimeout(timer);
    wake?.();
    lease.signal.removeEventListener("abort", stop);
    lease.close();
  };
  lease.signal.addEventListener("abort", stop, { once: true });
  if (lease.signal.aborted) stop();
  const guard = setInterval(() => {
    try {
      lease.assertAuthorized("frame");
    } catch {
      stop();
    }
  }, 100);
  guard.unref();
  const done = (async () => {
    let sequence = 0;
    let previous = "";
    try {
      while (!controller.signal.aborted) {
        lease.assertAuthorized("frame");
        const started = Date.now();
        const frame = await adapter.captureFrame({
          lease,
          sequence: sequence++,
          width: lease.viewport.width,
          height: lease.viewport.height,
        });
        if (controller.signal.aborted) break;
        lease.assertAuthorized("frame");
        const bytes =
          frame.bytes instanceof ArrayBuffer ? new Uint8Array(frame.bytes) : frame.bytes;
        const digest = `${frame.width}:${frame.height}:${createHash("sha256").update(bytes).digest("hex")}`;
        if (digest !== previous) {
          await deliver(frame, controller.signal);
          if (controller.signal.aborted) break;
          lease.assertAuthorized("frame");
          previous = digest;
        }
        await new Promise<void>((resolve) => {
          wake = resolve;
          timer = setTimeout(resolve, Math.max(0, intervalMs - (Date.now() - started)));
        });
        wake = undefined;
        timer = undefined;
      }
    } finally {
      clearInterval(guard);
      stop();
    }
  })();
  return { stop, done };
}
