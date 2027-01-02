/**
 * One control connection per leased emulator, opened on first use. Touch uses it only once it is
 * ready, so a gesture never waits for it and adb covers the time before and any failure.
 */
import type { AndroidScrcpyControlSession, AndroidTouchAction } from "./android-scrcpy.js";
import type { AndroidLiveInput } from "./android-interaction.js";

const RETRY_MS = 30_000;
const SEND_TIMEOUT_MS = 10_000;

export function createAndroidScrcpyControl(input: {
  signal: AbortSignal;
  open(signal: AbortSignal): Promise<AndroidScrcpyControlSession>;
  now?: () => number;
}): AndroidLiveInput & { close(): Promise<void> } {
  const now = input.now ?? Date.now;
  let opening: Promise<AndroidScrcpyControlSession> | undefined;
  let current: AndroidScrcpyControlSession | undefined;
  let retryAt = 0;
  let pointer: { x: number; y: number } | undefined;

  function open(): Promise<AndroidScrcpyControlSession> {
    input.signal.throwIfAborted();
    if (!opening) {
      if (now() < retryAt) return Promise.reject(new Error("NATIVE_SCRCPY_UNAVAILABLE"));
      const attempt = input.open(input.signal);
      opening = attempt;
      void attempt.then(
        (session) => {
          if (opening === attempt) current = session;
          else void session.close().catch(() => {});
          return undefined;
        },
        () => {
          if (opening !== attempt) return;
          opening = undefined;
          retryAt = now() + RETRY_MS;
        },
      );
    }
    return opening;
  }
  async function close(): Promise<void> {
    const attempt = opening;
    const session = current;
    opening = undefined;
    current = undefined;
    const held = pointer;
    pointer = undefined;
    if (session) {
      // Lifts a finger left down by a gesture that will not finish.
      if (held) await bounded(session.touch("cancel", held.x, held.y)).catch(() => {});
      await session.close().catch(() => {});
      return;
    }
    await attempt?.then((late) => late.close()).catch(() => {});
  }
  function bounded(work: Promise<void>, signal?: AbortSignal): Promise<void> {
    const stop = AbortSignal.any([
      AbortSignal.timeout(SEND_TIMEOUT_MS),
      input.signal,
      ...(signal ? [signal] : []),
    ]);
    return new Promise((resolve, reject) => {
      const abort = () => reject(new Error("NATIVE_SCRCPY_UNAVAILABLE"));
      stop.addEventListener("abort", abort, { once: true });
      work.then(resolve, reject).finally(() => stop.removeEventListener("abort", abort));
      if (stop.aborted) abort();
    });
  }
  /** A broken connection is dropped so the next use opens a new one. */
  async function send(work: Promise<void>, signal?: AbortSignal): Promise<void> {
    try {
      await bounded(work, signal);
    } catch (error) {
      pointer = undefined;
      void close();
      throw error;
    }
  }
  input.signal.addEventListener("abort", () => void close(), { once: true });

  return {
    ready() {
      if (current) return true;
      if (!input.signal.aborted) void open().catch(() => {});
      return false;
    },
    async touch(action: AndroidTouchAction, x: number, y: number, signal?: AbortSignal) {
      if (!current) throw new Error("NATIVE_SCRCPY_UNAVAILABLE");
      signal?.throwIfAborted();
      pointer = action === "down" || action === "move" ? { x, y } : undefined;
      await send(current.touch(action, x, y), signal);
    },
    async paste(text: string, signal: AbortSignal) {
      signal.throwIfAborted();
      let session: AndroidScrcpyControlSession | undefined;
      await bounded(
        open().then((value) => {
          session = value;
          return undefined;
        }),
        signal,
      );
      signal.throwIfAborted();
      await send(session!.paste(text), signal);
    },
    release() {
      const held = pointer;
      pointer = undefined;
      if (held && current) void send(current.touch("cancel", held.x, held.y)).catch(() => {});
    },
    close,
  };
}
