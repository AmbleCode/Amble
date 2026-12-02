import type { Readable } from "node:stream";
import { PortalFrameDecoder, PortalFrameMailbox, type PortalFrame } from "./linux-portal-frame.js";

/** One portal child pipe and one renderer generation. It never owns another session's ACK. */
export class PortalFrameSource {
  private readonly decoder: PortalFrameDecoder;
  private readonly mailbox: PortalFrameMailbox;
  private readonly ready: Promise<void>;
  private resolveReady: (() => void) | null = null;
  private rejectReady: ((reason: Error) => void) | null = null;
  private timer: ReturnType<typeof setTimeout>;
  private ended = false;
  private seenFirstFrame = false;
  private receiver: ((frame: PortalFrame) => void) | null = null;
  private held: PortalFrame | null = null;

  constructor(
    private readonly pipe: Readable,
    readonly sessionId: string,
    private readonly onEnd: (reason: "invalid-frame" | "child-ended" | "timeout") => void,
    firstFrameTimeoutMs = 15_000,
  ) {
    this.ready = new Promise<void>((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    // A child may die before the caller reaches waitForFirstFrame. Keep the
    // rejection observable to that caller without a process-level warning.
    void this.ready.catch(() => undefined);
    this.mailbox = new PortalFrameMailbox(
      sessionId,
      (_sessionId, frame) => {
        this.held = frame;
        this.receiver?.(frame);
      },
      (paused) => {
        if (paused) pipe.pause();
        else pipe.resume();
      },
    );
    this.decoder = new PortalFrameDecoder((frame) => {
      if (this.ended) return;
      try {
        this.mailbox.offer(frame);
        if (!this.seenFirstFrame) {
          this.seenFirstFrame = true;
          clearTimeout(this.timer);
          this.resolveReady?.();
          this.resolveReady = null;
          this.rejectReady = null;
        }
      } catch {
        this.finish("invalid-frame");
      }
    });
    this.timer = setTimeout(() => this.finish("timeout"), firstFrameTimeoutMs);
    this.timer.unref?.();
    pipe.on("data", this.onData);
    pipe.once("end", this.onPipeEnd);
    pipe.once("error", this.onPipeEnd);
    pipe.once("close", this.onPipeEnd);
  }

  waitForFirstFrame(): Promise<void> {
    return this.ready;
  }

  currentDimensions(): { width: number; height: number } | null {
    return this.held ? { width: this.held.width, height: this.held.height } : null;
  }

  ack(sessionId: string, sequence: number): boolean {
    return this.mailbox.ack(sessionId, sequence);
  }

  /** One capture window at a time; reconnect replays the last verified frame. */
  attach(receiver: (frame: PortalFrame) => void): () => void {
    if (this.ended || this.receiver) throw new Error("PORTAL_FRAME_BUSY");
    this.receiver = receiver;
    if (this.held) {
      try {
        receiver(this.held);
      } catch {
        this.finish("invalid-frame");
        throw new Error("PORTAL_FRAME_DELIVERY_FAILED");
      }
    }
    return () => {
      if (this.receiver === receiver) this.receiver = null;
    };
  }

  close(): void {
    this.finish("child-ended", false);
  }

  private readonly onData = (chunk: Buffer): void => {
    if (this.ended) return;
    try {
      this.decoder.push(chunk);
    } catch {
      this.finish("invalid-frame");
    }
  };

  private readonly onPipeEnd = (): void => this.finish("child-ended");

  private finish(reason: "invalid-frame" | "child-ended" | "timeout", notify = true): void {
    if (this.ended) return;
    this.ended = true;
    clearTimeout(this.timer);
    this.mailbox.close();
    this.receiver = null;
    this.held = null;
    this.pipe.off("data", this.onData);
    this.pipe.off("end", this.onPipeEnd);
    this.pipe.off("error", this.onPipeEnd);
    this.pipe.off("close", this.onPipeEnd);
    this.pipe.pause();
    this.rejectReady?.(new Error(`PORTAL_FRAME_${reason.toUpperCase().replaceAll("-", "_")}`));
    this.resolveReady = null;
    this.rejectReady = null;
    if (notify) this.onEnd(reason);
  }
}
