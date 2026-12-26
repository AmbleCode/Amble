import { randomUUID } from "node:crypto";
import {
  StreamDesktopPrivacyCurtainResultSchema,
  type StreamDesktopPrivacyCurtainAction,
  type StreamDesktopPrivacyCurtainResult,
} from "@getpaseo/protocol/whole-desktop";
import type {
  StreamEnginePrivacyCurtainRequest,
  StreamEnginePrivacyCurtainResponse,
} from "@getpaseo/protocol/stream-engine";

/** The helper may need a moment to take hold of every display; later than this means unknown. */
const CURTAIN_REQUEST_TIMEOUT_MS = 8_000;

const unknown = (): StreamDesktopPrivacyCurtainResult => ({
  status: "denied",
  code: "STREAM_UNAVAILABLE",
  reason: "unknown",
});

/** One outstanding request to the host engine. A deadline reports unknown and never retries. */
export class PrivacyCurtainRequests {
  private pending: {
    requestId: string;
    resolve(result: StreamDesktopPrivacyCurtainResult): void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;

  constructor(private readonly send: (message: StreamEnginePrivacyCurtainRequest) => void) {}

  request(action: StreamDesktopPrivacyCurtainAction): Promise<StreamDesktopPrivacyCurtainResult> {
    if (this.pending)
      return Promise.resolve({
        status: "denied",
        code: "STREAM_UNAVAILABLE",
        reason: "unavailable",
      });
    const requestId = `curtain-${randomUUID()}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.finish(requestId, unknown()), CURTAIN_REQUEST_TIMEOUT_MS);
      timer.unref?.();
      this.pending = { requestId, resolve, timer };
      try {
        this.send({ type: "stream.engine.privacy-curtain.request", requestId, action });
      } catch {
        this.finish(requestId, unknown());
      }
    });
  }

  /** Fire and forget: the engine is asked to lift the cover and nothing waits for the answer. */
  releaseQuietly(): void {
    try {
      this.send({
        type: "stream.engine.privacy-curtain.request",
        requestId: `curtain-${randomUUID()}`,
        action: "release",
      });
    } catch {
      /* The engine's own lease lifts the cover when the bridge is gone. */
    }
  }

  response(message: StreamEnginePrivacyCurtainResponse): void {
    if (this.pending?.requestId !== message.payload.requestId) return;
    const parsed = StreamDesktopPrivacyCurtainResultSchema.safeParse(message.payload.result);
    this.finish(message.payload.requestId, parsed.success ? parsed.data : unknown());
  }

  dispose(): void {
    if (this.pending)
      this.finish(this.pending.requestId, { status: "denied", code: "STREAM_REVOKED" });
  }

  private finish(requestId: string, result: StreamDesktopPrivacyCurtainResult): void {
    const pending = this.pending;
    if (!pending || pending.requestId !== requestId) return;
    clearTimeout(pending.timer);
    this.pending = null;
    pending.resolve(result);
  }
}
