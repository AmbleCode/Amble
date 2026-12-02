/**
 * Synchronous adapter from the async owner open to a `DaemonTransport`.
 *
 * The Studio raw bridge calls `createTransport` synchronously and then attaches
 * its listeners. The owner path is asynchronous: it selects a route, opens a
 * pinned encrypted channel and exchanges `lyre.owner.admit` for
 * `lyre.owner.ready`. The host sends its own `ws.hello` immediately after
 * `owner.ready`, often in the same event turn, so a transport returned after the
 * await would drop that frame.
 *
 * This adapter returns a transport synchronously and owns the gap:
 *
 * - The open starts on a microtask, so a caller can attach error and close
 *   listeners before anything can fail. A close or abort before that point stops
 *   the open before any networking: the service is never called.
 * - Frames arriving after admission are buffered in order, with their binary
 *   flag, until `open` is emitted, then delivered in order. Nothing is delivered
 *   before `open`, because the caller's answer to the host's `hello` calls
 *   `send` and must not throw on a channel it has not been told is open.
 * - The buffer is drained with a cursor, so a frame delivered from inside a
 *   handler extends the same pass instead of being dropped or reordered.
 * - The buffer is bounded by both frame count and bytes. Exceeding either closes
 *   the channel rather than growing without limit.
 * - This adapter observes the admitted channel's own close and error, so a host
 *   revocation reaches the bridge. Those observers are owned and disposed here.
 * - A denial, revocation, timeout or substitution ends the transport with a
 *   sanitised code, cancels the in-flight open and releases every resource. No
 *   credential, code or path is included.
 * - A channel is bound to one open. It is never reused for a later probe, and
 *   `close()` cancels the pending open rather than leaving it running.
 */
import type { DaemonTransport } from "@getpaseo/client";
import type { StudioConnectionsService } from "../service";

/** Frames held while the caller attaches its listeners. */
export const MAX_BUFFERED_FRAMES = 64;
export const MAX_BUFFERED_BYTES = 8 * 1024 * 1024;
/** Default deadline for one owner open, including route selection and admission. */
export const DEFAULT_OPEN_TIMEOUT_MS = 60_000;

export interface AdmittedStudioTransportOptions {
  readonly signal?: AbortSignal;
  readonly openTimeoutMs?: number;
  readonly maxBufferedFrames?: number;
  readonly maxBufferedBytes?: number;
}

type Phase = "opening" | "admitted" | "failed" | "closed";

interface BufferedFrame {
  readonly data: unknown;
  readonly isBinary: boolean;
  readonly bytes: number;
}

function frameBytes(data: unknown): number {
  if (typeof data === "string") return new TextEncoder().encode(data).byteLength;
  if (data instanceof ArrayBuffer) return data.byteLength;
  if (ArrayBuffer.isView(data)) return data.byteLength;
  return 0;
}

export function createStudioAdmittedTransport(
  service: StudioConnectionsService,
  id: string,
  options: AdmittedStudioTransportOptions = {},
): DaemonTransport {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onAbort, { once: true });

  let phase: Phase = "opening";
  let transport: DaemonTransport | undefined;
  let releaseOpened: (() => void) | undefined;
  /** Observers this adapter owns on the admitted channel. Disposed with it. */
  let ownedCleanups: Array<() => void> = [];

  const opens = new Set<() => void>();
  const messages = new Set<(data: unknown, isBinary: boolean) => void>();
  const errors = new Set<(event?: unknown) => void>();
  const closes = new Set<(event?: unknown) => void>();

  const buffer: BufferedFrame[] = [];
  let cursor = 0;
  let bufferedBytes = 0;
  let delivering = false;
  const maxFrames = options.maxBufferedFrames ?? MAX_BUFFERED_FRAMES;
  const maxBytes = options.maxBufferedBytes ?? MAX_BUFFERED_BYTES;

  const openedGate = new Promise<void>((resolveOpened) => {
    releaseOpened = resolveOpened;
  });

  const settled = { open: false, close: false };

  const timer = setTimeout(() => {
    if (phase === "opening") failWith("STUDIO_ADMITTED_OPEN_TIMEOUT");
  }, options.openTimeoutMs ?? DEFAULT_OPEN_TIMEOUT_MS);
  timer.unref?.();

  function emitOpen() {
    if (settled.open || settled.close || phase !== "admitted") return;
    settled.open = true;
    for (const handler of Array.from(opens)) handler();
  }

  function emitError(event: unknown) {
    for (const handler of Array.from(errors)) handler(event);
  }

  function disposeOwned() {
    for (const cleanup of ownedCleanups.splice(0)) {
      try {
        cleanup();
      } catch {
        /* Already detached. */
      }
    }
  }

  function emitClose(event?: unknown) {
    if (settled.close) return;
    settled.close = true;
    disposeOwned();
    for (const handler of Array.from(closes)) handler(event);
    opens.clear();
    messages.clear();
    errors.clear();
    closes.clear();
  }

  /**
   * Ends the transport on a sanitised code. It cancels the in-flight open, so a
   * denial never leaves a pending route selection or admission running, and it
   * releases every observer and timer this adapter owns.
   */
  function failWith(code: string) {
    if (phase === "closed" || phase === "failed") return;
    phase = "failed";
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onAbort);
    releaseOpened?.();
    controller.abort();
    disposeOwned();
    try {
      transport?.close(1008, code);
    } catch {
      /* Already closed. */
    }
    emitError(Object.assign(new Error(code), { code }));
    emitClose({ code: 1008, reason: code });
  }

  /** Delivers everything buffered, in order, including frames arriving mid-pass. */
  function deliverPending() {
    if (delivering) return;
    delivering = true;
    try {
      // A frame pushed by a handler extends this same pass, so none is lost.
      while (cursor < buffer.length) {
        const frame = buffer[cursor++];
        if (frame === undefined) break;
        bufferedBytes -= frame.bytes;
        for (const handler of Array.from(messages)) handler(frame.data, frame.isBinary);
      }
      buffer.length = 0;
      cursor = 0;
      bufferedBytes = 0;
    } finally {
      delivering = false;
    }
  }

  /**
   * Accepts one frame from the admitted channel. Nothing is delivered before
   * `open` has been emitted, because the caller's answer to the host's `hello`
   * calls `send` and must not throw on a channel it was not told is open.
   */
  function forward(data: unknown, isBinary: boolean) {
    if (phase === "closed" || phase === "failed") return;
    if (settled.open && messages.size > 0) {
      for (const handler of Array.from(messages)) handler(data, isBinary);
      return;
    }
    const bytes = frameBytes(data);
    if (buffer.length - cursor >= maxFrames || bufferedBytes + bytes > maxBytes) {
      failWith("STUDIO_ADMITTED_BUFFER_LIMIT");
      return;
    }
    buffer.push({ data, isBinary, bytes });
    bufferedBytes += bytes;
  }

  function teardown(code: number | undefined, reason: string | undefined) {
    phase = "closed";
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onAbort);
    releaseOpened?.();
    // Cancels an in-flight open and any pending route selection.
    controller.abort();
    disposeOwned();
    try {
      transport?.close(code, reason);
    } catch {
      /* Already closed. */
    }
    emitClose({ code: code ?? 1000, reason: reason ?? "STUDIO_ADMITTED_CLOSED" });
  }

  // The open starts on a microtask, not inside the factory. A synchronous factory
  // that could fail before returning would give the caller no chance to attach an
  // error or close listener and so no way to observe the refusal.
  queueMicrotask(() => {
    void (async () => {
      // Closed or aborted before the open began: nothing is dialled at all.
      if (settled.close || controller.signal.aborted) {
        teardown(undefined, undefined);
        return;
      }
      try {
        const opened = await service.open(id, {
          signal: controller.signal,
          // The service keeps its listener attached after admission and routes
          // every later frame here, in order.
          onFrames: forward,
        });
        const admitted = opened.transport;
        transport = admitted ?? undefined;
        if (!admitted) {
          failWith("AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED");
          return;
        }
        phase = "admitted";
        clearTimeout(timer);
        options.signal?.removeEventListener("abort", onAbort);
        releaseOpened?.();
        if (settled.close) {
          try {
            opened.dispose();
          } catch {
            /* Already closed. */
          }
          return;
        }
        // Observe the real channel, so a host revocation or transport failure
        // reaches the bridge even though this adapter owns the transport.
        ownedCleanups.push(
          admitted.onError((event) => {
            if (settled.close) return;
            emitError(event);
          }),
          admitted.onClose((event) => {
            if (settled.close) return;
            emitClose(event);
          }),
        );
        // Open fires only once the caller has had a chance to attach listeners.
        // Resolving the gate is idempotent, so attachment order does not matter.
        await openedGate;
        if (settled.close) return;
        emitOpen();
        // Frames buffered from the admission turn, now that `send` works.
        deliverPending();
      } catch (error) {
        clearTimeout(timer);
        const code =
          typeof (error as { code?: unknown })?.code === "string"
            ? (error as { code: string }).code
            : "AMBLE_STUDIO_CONNECTION_ROUTE_UNAVAILABLE";
        failWith(code);
      }
    })();
  });

  return {
    send: (data) => {
      if (phase !== "admitted" || !transport) {
        throw Object.assign(new Error("Studio host is not admitted"), {
          code: "STUDIO_CHANNEL_NOT_ADMITTED",
        });
      }
      transport.send(data);
    },
    close: (code, reason) => {
      if (settled.close) return;
      teardown(code, reason);
    },
    onOpen: (handler) => {
      opens.add(handler);
      if (settled.open) handler();
      return () => opens.delete(handler);
    },
    onMessage: (handler) => {
      messages.add(handler);
      // Attaching releases the open gate. Buffered frames are delivered only
      // after `open`, so the caller can answer the host's hello.
      releaseOpened?.();
      return () => messages.delete(handler);
    },
    onError: (handler) => {
      errors.add(handler);
      return () => errors.delete(handler);
    },
    onClose: (handler) => {
      closes.add(handler);
      if (settled.close) handler();
      return () => closes.delete(handler);
    },
  };
}
