import { randomBytes } from "node:crypto";
import type {
  StreamWindowSizeRequest,
  StreamWindowSizeResult,
} from "@getpaseo/protocol/remote-desktop";
import type {
  StreamEngineResizeRequest,
  StreamEngineResizeResponse,
} from "@getpaseo/protocol/stream-engine";

/** Correlation belongs to the registered engine; replacing it cancels all pending work. */
export class WindowSizeRequests {
  private readonly pending = new Map<
    string,
    {
      sessionId: string;
      settle(result: StreamWindowSizeResult): void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  constructor(private readonly send: (message: StreamEngineResizeRequest) => void) {}

  request(sessionId: string, size: StreamWindowSizeRequest): Promise<StreamWindowSizeResult> {
    if (
      this.pending.size >= 16 ||
      [...this.pending.values()].some((p) => p.sessionId === sessionId)
    )
      return Promise.resolve({ status: "denied", code: "STREAM_RESIZE_BUSY" });
    const requestId = `app-size-${randomBytes(16).toString("hex")}`;
    return new Promise((settle) => {
      const timer = setTimeout(
        () => this.finish(requestId, { status: "denied", code: "STREAM_RESIZE_FAILED" }),
        15_000,
      );
      timer.unref?.();
      this.pending.set(requestId, { sessionId, settle, timer });
      try {
        this.send({ type: "stream.engine.resize.request", requestId, sessionId, size });
      } catch {
        this.finish(requestId, { status: "denied", code: "STREAM_UNAVAILABLE" });
      }
    });
  }

  response(message: StreamEngineResizeResponse): void {
    const { requestId, sessionId, result } = message.payload;
    if (this.pending.get(requestId)?.sessionId === sessionId) this.finish(requestId, result);
  }

  cancel(sessionId: string): void {
    for (const [id, pending] of this.pending) {
      if (pending.sessionId === sessionId)
        this.finish(id, { status: "denied", code: "STREAM_REVOKED" });
    }
  }

  private finish(id: string, result: StreamWindowSizeResult): void {
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    clearTimeout(pending.timer);
    pending.settle(result);
  }
}
