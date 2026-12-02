import { randomUUID } from "node:crypto";
import {
  StreamBitrateResultSchema,
  type StreamBitrateResult,
} from "@getpaseo/protocol/remote-desktop";
import type {
  StreamEngineBitrateRequest,
  StreamEngineBitrateResponse,
} from "@getpaseo/protocol/stream-engine";

/** One bounded request per session. Deadlines report an unknown result and never retry. */
export class BitrateRequests {
  private readonly pending = new Map<
    string,
    {
      sessionId: string;
      maxBitrateKbps: number | null;
      fresh(): boolean;
      resolve(result: StreamBitrateResult): void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  constructor(private readonly send: (message: StreamEngineBitrateRequest) => void) {}

  request(
    sessionId: string,
    maxBitrateKbps: number | null,
    fresh: () => boolean,
  ): Promise<StreamBitrateResult> {
    if (
      this.pending.size >= 8 ||
      [...this.pending.values()].some((item) => item.sessionId === sessionId)
    )
      return Promise.resolve({ status: "denied", code: "STREAM_UNAVAILABLE", reason: "busy" });
    const requestId = `bitrate-${randomUUID()}`;
    return new Promise((resolve) => {
      const timer = setTimeout(
        () =>
          this.finish(requestId, {
            status: "denied",
            code: "STREAM_UNAVAILABLE",
            reason: "unknown",
          }),
        5_000,
      );
      timer.unref?.();
      this.pending.set(requestId, { sessionId, maxBitrateKbps, fresh, resolve, timer });
      try {
        this.send({ type: "stream.engine.bitrate.request", requestId, sessionId, maxBitrateKbps });
      } catch {
        this.finish(requestId, { status: "denied", code: "STREAM_UNAVAILABLE", reason: "unknown" });
      }
    });
  }

  response(message: StreamEngineBitrateResponse): void {
    const pending = this.pending.get(message.payload.requestId);
    if (!pending || pending.sessionId !== message.payload.sessionId) return;
    const parsed = StreamBitrateResultSchema.safeParse(message.payload.result);
    const result = parsed.success ? parsed.data : null;
    if (
      !result ||
      (result.status === "applied" &&
        (result.maxBitrateKbps !== pending.maxBitrateKbps ||
          result.effectiveMaxBitrateKbps > (pending.maxBitrateKbps ?? 50_000)))
    ) {
      this.finish(message.payload.requestId, {
        status: "denied",
        code: "STREAM_UNAVAILABLE",
        reason: "unknown",
      });
    } else this.finish(message.payload.requestId, result);
  }

  cancel(sessionId: string): void {
    for (const [id, pending] of this.pending)
      if (pending.sessionId === sessionId)
        this.finish(id, { status: "denied", code: "STREAM_REVOKED" });
  }

  private finish(requestId: string, result: StreamBitrateResult): void {
    const pending = this.pending.get(requestId);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(requestId);
    pending.resolve(pending.fresh() ? result : { status: "denied", code: "STREAM_REVOKED" });
  }
}
