import { randomBytes } from "node:crypto";
import { NATIVE_PREVIEW_MAX_FRAME_BYTES } from "@getpaseo/protocol/native-preview";
import type {
  NativeVideoEngineDaemonMessage,
  NativeVideoEngineHostMessage,
} from "@getpaseo/protocol/native-preview-video";
import type { NativeMediaEngine } from "./media-sessions.js";
import type { AndroidVideoAccessUnit } from "./android-video.js";

/** Only the authenticated local daemon.manage RTC engine owns this bridge. */
export class NativeMediaEngineBridge implements NativeMediaEngine {
  private send: ((message: NativeVideoEngineDaemonMessage) => void) | null = null;
  private pending = new Map<string, { sourceId: string; finish(ok: boolean): void }>();
  private sources = new Map<string, () => void>();
  register(send: (message: NativeVideoEngineDaemonMessage) => void): () => void {
    this.retire();
    this.send = send;
    return () => {
      if (this.send === send) this.retire();
    };
  }
  result(message: NativeVideoEngineHostMessage): void {
    const pending = this.pending.get(message.payload.requestId);
    if (pending && pending.sourceId === message.payload.sourceId)
      pending.finish(message.payload.ok);
  }
  async open(input: Parameters<NativeMediaEngine["open"]>[0]) {
    if (!this.send || input.signal.aborted || this.sources.has(input.sourceId))
      throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    const send = this.send;
    const controller = new AbortController();
    const signal = AbortSignal.any([input.signal, controller.signal]);
    let closed = false;
    let busy = false;
    const close = () => {
      if (closed) return;
      closed = true;
      controller.abort();
      input.signal.removeEventListener("abort", close);
      this.sources.delete(input.sourceId);
      try {
        send({ type: "preview.native.engine.close", sourceId: input.sourceId });
      } catch {
        /* Owner is gone. */
      }
    };
    this.sources.set(input.sourceId, close);
    input.signal.addEventListener("abort", close, { once: true });
    const request = async (message: NativeVideoEngineDaemonMessage, cancellation = signal) => {
      if (closed || signal.aborted || cancellation.aborted || this.send !== send)
        throw new Error("PREVIEW_ACCESS_REVOKED");
      const requestId = randomBytes(16).toString("base64url");
      const ok = await new Promise<boolean>((resolve) => {
        let timer: ReturnType<typeof setTimeout>;
        const stopTimer = () => clearTimeout(timer);
        const finish = (succeeded: boolean) => {
          stopTimer();
          cancellation.removeEventListener("abort", abort);
          signal.removeEventListener("abort", abort);
          this.pending.delete(requestId);
          resolve(succeeded);
        };
        const abort = () => finish(false);
        timer = setTimeout(abort, 8000);
        timer.unref();
        this.pending.set(requestId, { sourceId: input.sourceId, finish });
        cancellation.addEventListener("abort", abort, { once: true });
        signal.addEventListener("abort", abort, { once: true });
        try {
          send({ ...message, requestId } as NativeVideoEngineDaemonMessage);
        } catch {
          finish(false);
        }
      });
      if (!ok || closed || signal.aborted || cancellation.aborted || this.send !== send)
        throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    };
    try {
      await request({
        type: "preview.native.engine.bind.request",
        requestId: "",
        sourceId: input.sourceId,
        sessionId: input.sessionId,
        width: input.width,
        height: input.height,
      });
    } catch (error) {
      close();
      throw error;
    }
    let previous = -1;
    return {
      frame: async (frame, cancellation) => {
        if (
          busy ||
          frame.width !== input.width ||
          frame.height !== input.height ||
          frame.codec !== "png" ||
          !Number.isSafeInteger(frame.sequence) ||
          frame.sequence <= previous
        )
          throw new Error("NATIVE_FRAME_INVALID");
        const bytes = Buffer.from(
          frame.bytes instanceof ArrayBuffer ? new Uint8Array(frame.bytes) : frame.bytes,
        );
        if (
          bytes.length < 33 ||
          bytes.length > NATIVE_PREVIEW_MAX_FRAME_BYTES ||
          ![137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value) ||
          bytes.readUInt32BE(16) !== frame.width ||
          bytes.readUInt32BE(20) !== frame.height
        )
          throw new Error("NATIVE_FRAME_INVALID");
        busy = true;
        try {
          await request(
            {
              type: "preview.native.engine.frame.request",
              requestId: "",
              sourceId: input.sourceId,
              sequence: frame.sequence,
              width: frame.width,
              height: frame.height,
              pngBase64: bytes.toString("base64"),
            },
            cancellation,
          );
          previous = frame.sequence;
        } finally {
          busy = false;
        }
      },
      unit: async (unit: AndroidVideoAccessUnit, cancellation: AbortSignal) => {
        if (
          busy ||
          unit.width !== input.width ||
          unit.height !== input.height ||
          unit.format !== "annex-b" ||
          unit.timestampOrigin !== "host-arrival" ||
          !/^avc1\.[0-9a-f]{6}$/iu.test(unit.codec) ||
          !Number.isSafeInteger(unit.sequence) ||
          unit.sequence <= previous ||
          !Number.isSafeInteger(unit.timestampUs) ||
          unit.timestampUs < 0 ||
          !Number.isSafeInteger(unit.configurationGeneration) ||
          unit.configurationGeneration < 1 ||
          unit.bytes.byteLength < 5 ||
          unit.bytes.byteLength > NATIVE_PREVIEW_MAX_FRAME_BYTES
        )
          throw new Error("NATIVE_FRAME_INVALID");
        busy = true;
        try {
          await request(
            {
              type: "preview.native.engine.unit.request",
              requestId: "",
              sourceId: input.sourceId,
              sessionId: input.sessionId,
              sequence: unit.sequence,
              codec: unit.codec,
              format: unit.format,
              width: unit.width,
              height: unit.height,
              bytesBase64: Buffer.from(unit.bytes).toString("base64"),
              keyframe: unit.keyframe,
              timestampUs: unit.timestampUs,
              timestampOrigin: unit.timestampOrigin,
              discontinuity: unit.discontinuity,
              configurationGeneration: unit.configurationGeneration,
            },
            cancellation,
          );
          previous = unit.sequence;
        } finally {
          busy = false;
        }
      },
      close: async () => close(),
    } satisfies Awaited<ReturnType<NativeMediaEngine["open"]>>;
  }
  private retire(): void {
    for (const close of this.sources.values()) close();
    this.send = null;
    for (const pending of this.pending.values()) pending.finish(false);
  }
}
