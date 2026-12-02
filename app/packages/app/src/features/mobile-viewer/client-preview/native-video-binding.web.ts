import type { NativeSimulatorChannel } from "./simulator-channel";
import { openNativeRtcVideo, type NativeRtcVideoControl } from "./native-video-viewer";

/** PNG/input return immediately; optional media never owns their request queue. */
export async function attachNativeVideo(
  channel: NativeSimulatorChannel,
  signal?: AbortSignal,
  allowRelayRetry = false,
): Promise<NativeSimulatorChannel> {
  const control = (channel as NativeSimulatorChannel & { video?: NativeRtcVideoControl }).video;
  if (!control) return channel;
  if (signal?.aborted) {
    channel.close();
    throw new Error("PREVIEW_DISCONNECTED");
  }
  const abort = new AbortController();
  const listeners = new Set<(stream: MediaStream | null) => void>();
  let stream: MediaStream | null = null;
  let viewer: Awaited<ReturnType<typeof openNativeRtcVideo>> | undefined;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    signal?.removeEventListener("abort", close);
    abort.abort();
    void viewer?.close();
    stream = null;
    listeners.clear();
    channel.close();
  };
  signal?.addEventListener("abort", close, { once: true });
  const start = async () => {
    try {
      try {
        viewer = await openNativeRtcVideo(control, abort.signal);
      } catch (error) {
        // A timed-out open may still be completing on the host. Keep PNG/input
        // and wait for the SDK to retire that exact late session.
        if (error instanceof Error && error.message === "PREVIEW_CONNECTION_TIMEOUT") throw error;
        if (!allowRelayRetry || closed || abort.signal.aborted) throw error;
        // The failed attempt has fully closed before requesting a new paid grant.
        viewer = await openNativeRtcVideo(control, abort.signal, "relay");
      }
      if (closed || abort.signal.aborted) {
        await viewer.close();
        return;
      }
      stream = viewer.stream;
      for (const listener of listeners) listener(stream);
    } catch {
      /* PNG and its separately authorized controls remain available. */
    }
  };
  void start();
  return {
    get binding() {
      return channel.binding;
    },
    get viewport() {
      return channel.viewport;
    },
    get idleDeadlineAt() {
      return channel.idleDeadlineAt;
    },
    get idleSettings() {
      return channel.idleSettings;
    },
    get videoStream() {
      return stream;
    },
    onVideoStream(listener) {
      if (closed) return () => {};
      listeners.add(listener);
      if (stream) listener(stream);
      return () => {
        listeners.delete(listener);
      };
    },
    capture: (input) => channel.capture(input),
    input: (input) => channel.input(input),
    ...(channel.keepRunning ? { keepRunning: () => channel.keepRunning!() } : {}),
    ...(channel.idleStatus ? { idleStatus: () => channel.idleStatus!() } : {}),
    close,
  };
}
