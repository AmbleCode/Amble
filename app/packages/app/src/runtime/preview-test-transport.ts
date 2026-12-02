import type { DaemonTransportFactory } from "@getpaseo/client/internal/daemon-client-transport-types";
import { isPreviewTestEndpoint } from "./preview-test-endpoint";

/** Older installed private viewers authenticate HTTP but omit their WS gateway header. */
export function previewTestTransport(endpoint: string): DaemonTransportFactory | undefined {
  if (!isPreviewTestEndpoint(endpoint)) return undefined;
  return () => {
    const message = new Set<(data: unknown, binary: boolean) => void>();
    const opened = new Set<() => void>();
    const closed = new Set<(event?: unknown) => void>();
    const errors = new Set<(event?: unknown) => void>();
    const controller = new AbortController();
    let token: string | undefined;
    let stopped = false;
    let pending = 0;
    let sending = Promise.resolve();
    const request = async (body: object, signal = controller.signal) => {
      const response = await fetch("/__amble/test-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal,
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`PREVIEW_TEST_HTTP_${response.status}`);
      return response.json() as Promise<{
        token?: string;
        frames?: string[];
        closed?: { code: number; reason: string };
      }>;
    };
    const close = (event?: unknown) => {
      if (stopped) return;
      stopped = true;
      controller.abort();
      if (token) void request({ op: "close", token }, AbortSignal.timeout(3000)).catch(() => {});
      for (const handler of closed) handler(event);
    };
    const fail = (error: unknown) => {
      if (stopped) return;
      for (const handler of errors) handler(error);
      close({ code: 1006, reason: "PREVIEW_TEST_HTTP_FAILED" });
    };
    const start = async () => {
      const result = await request({ op: "open" });
      if (typeof result.token !== "string") throw new Error("PREVIEW_TEST_HTTP_INVALID");
      token = result.token;
      if (stopped) {
        void request({ op: "close", token }, AbortSignal.timeout(3000)).catch(() => {});
        return;
      }
      for (const handler of opened) handler();
      // The open handler queues hello. Send it before reserving a long HTTP poll.
      await sending;
      while (!controller.signal.aborted) {
        const batch = await request({ op: "poll", token });
        for (const frame of batch.frames ?? [])
          for (const handler of message) handler(frame, false);
        if (batch.closed) {
          close(batch.closed);
          return;
        }
      }
    };
    queueMicrotask(() => {
      void start().catch(fail);
    });
    return {
      send(data) {
        if (
          stopped ||
          !token ||
          typeof data !== "string" ||
          new TextEncoder().encode(data).byteLength > 120 * 1024 ||
          ++pending > 32
        )
          throw new Error("PREVIEW_TEST_FRAME_DENIED");
        sending = sending
          .then(async () => {
            await request({ op: "send", token, frame: data });
            return;
          })
          .catch(fail)
          .finally(() => {
            pending--;
          });
      },
      close: () => close({ code: 1000, reason: "Preview closed" }),
      onMessage(handler) {
        message.add(handler);
        return () => {
          message.delete(handler);
        };
      },
      onOpen(handler) {
        opened.add(handler);
        return () => {
          opened.delete(handler);
        };
      },
      onClose(handler) {
        closed.add(handler);
        return () => {
          closed.delete(handler);
        };
      },
      onError(handler) {
        errors.add(handler);
        return () => {
          errors.delete(handler);
        };
      },
    };
  };
}
