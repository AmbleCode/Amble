// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { Logger } from "pino";

import type {
  LiveCallEvent,
  LiveCallProtocol,
  LiveCallTransport,
} from "./types.js";

const KEEPALIVE_CHECK_INTERVAL_MS = 10_000;

export interface LiveCallSessionOptions {
  protocol: LiveCallProtocol;
  transport: LiveCallTransport;
  logger: Logger;
  /** Every event the provider produced, in order, including its own close. */
  onEvent(event: LiveCallEvent): void;
  now?(): number;
  keepAliveCheckEveryMs?: number;
}

/**
 * One speech-to-speech call: the socket, the provider's frames and the conversation's
 * events. It owns no policy (whether the feature is on, which provider, what the user may
 * show it); the voice session above decides those and hands this one a protocol and a socket.
 */
export class LiveCallSession {
  private readonly protocol: LiveCallProtocol;
  private readonly transport: LiveCallTransport;
  private readonly logger: Logger;
  private readonly onEvent: (event: LiveCallEvent) => void;
  private readonly now: () => number;
  private readonly keepAliveCheckEveryMs: number;

  private keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  private open = false;
  private closed = false;
  private ready = false;

  constructor(options: LiveCallSessionOptions) {
    this.protocol = options.protocol;
    this.transport = options.transport;
    this.logger = options.logger;
    this.onEvent = options.onEvent;
    this.now = options.now ?? Date.now;
    this.keepAliveCheckEveryMs = options.keepAliveCheckEveryMs ?? KEEPALIVE_CHECK_INTERVAL_MS;
  }

  get isOpen(): boolean {
    return this.open;
  }

  get isReady(): boolean {
    return this.ready;
  }

  async start(): Promise<void> {
    if (this.open || this.closed) return;
    this.transport.onMessage((raw) => this.handleMessage(raw));
    this.transport.onError((error) => {
      this.logger.warn({ err: error }, "Live call socket error");
      this.emit({ type: "error", message: error.message });
    });
    this.transport.onClose(({ code, reason }) => {
      if (!this.open) return;
      this.open = false;
      this.stopKeepAlive();
      this.emit({ type: "closed", code, reason });
    });
    await this.transport.connect();
    if (this.closed) {
      this.transport.close();
      return;
    }
    this.open = true;
    for (const frame of this.protocol.setupFrames()) {
      this.transport.send(frame);
    }
    this.startKeepAlive();
  }

  /** One microphone chunk, base64 PCM16 at 16 kHz. */
  sendAudio(base64Pcm16: string): void {
    if (!this.open || this.closed || base64Pcm16.length === 0) return;
    this.transport.send(this.protocol.audioFrame(base64Pcm16));
  }

  /** The microphone was muted mid-sentence: end the user's turn now. */
  sendAudioEnd(): void {
    if (!this.open || this.closed) return;
    const frame = this.protocol.audioEndFrame();
    if (frame) this.transport.send(frame);
  }

  /** Stop the model speaking now, when the user asks it to. */
  cancelSpeech(): void {
    if (!this.open || this.closed) return;
    const frame = this.protocol.cancelFrame();
    if (frame) this.transport.send(frame);
  }

  /**
   * A still photo the user showed the call. A provider that documents no picture input takes
   * none, and the call says so instead of pretending it saw one.
   */
  sendImage(base64Image: string, mimeType: string): void {
    if (!this.open || this.closed) return;
    const frames = this.protocol.imageFrames(base64Image, mimeType);
    if (frames.length === 0) {
      this.emit({ type: "image_ignored" });
      return;
    }
    for (const frame of frames) this.transport.send(frame);
  }

  stop(): void {
    if (this.closed) return;
    this.closed = true;
    this.open = false;
    this.stopKeepAlive();
    try {
      this.transport.close();
    } catch (error) {
      this.logger.warn({ err: error }, "Live call socket did not close cleanly");
    }
  }

  private handleMessage(raw: string): void {
    if (!this.open || this.closed) return;
    let events: LiveCallEvent[];
    try {
      events = this.protocol.decode(raw);
    } catch (error) {
      this.logger.warn({ err: error }, "Live call frame could not be decoded");
      return;
    }
    for (const event of events) {
      if (event.type === "ready") this.ready = true;
      this.emit(event);
    }
  }

  private startKeepAlive(): void {
    if (this.keepAliveTimer) return;
    this.keepAliveTimer = setInterval(() => {
      if (!this.open || this.closed) return;
      const frame = this.protocol.keepAliveFrame(this.now());
      if (frame) this.transport.send(frame);
    }, this.keepAliveCheckEveryMs);
  }

  private stopKeepAlive(): void {
    if (!this.keepAliveTimer) return;
    clearInterval(this.keepAliveTimer);
    this.keepAliveTimer = null;
  }

  private emit(event: LiveCallEvent): void {
    try {
      this.onEvent(event);
    } catch (error) {
      this.logger.warn({ err: error }, "Live call event handler threw");
    }
  }
}
