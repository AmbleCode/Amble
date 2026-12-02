/** Local-only RGBA frames from the GNOME portal media child. Never a wire format. */
export const PORTAL_FRAME_HEADER_BYTES = 20;
export const PORTAL_FRAME_MAX_WIDTH = 3840;
export const PORTAL_FRAME_MAX_HEIGHT = 2160;
export const PORTAL_FRAME_MAX_BYTES = PORTAL_FRAME_MAX_WIDTH * PORTAL_FRAME_MAX_HEIGHT * 4;
const MAGIC = "LVR1";

export interface PortalFrame {
  width: number;
  height: number;
  sequence: number;
  rgba: Buffer;
}

/** A failed or malformed child stream is terminal; no raw frame data enters logs. */
export class PortalFrameDecoder {
  private readonly header = Buffer.alloc(PORTAL_FRAME_HEADER_BYTES);
  private headerBytes = 0;
  private pixels: Buffer | null = null;
  private pixelBytes = 0;
  private width = 0;
  private height = 0;
  private sequence = 0;
  private failed = false;

  constructor(private readonly onFrame: (frame: PortalFrame) => void) {}

  push(chunk: Buffer): void {
    if (this.failed) throw new Error("PORTAL_FRAME_INVALID");
    let offset = 0;
    while (offset < chunk.length) {
      if (!this.pixels) {
        const count = Math.min(PORTAL_FRAME_HEADER_BYTES - this.headerBytes, chunk.length - offset);
        chunk.copy(this.header, this.headerBytes, offset, offset + count);
        this.headerBytes += count;
        offset += count;
        if (this.headerBytes !== PORTAL_FRAME_HEADER_BYTES) continue;
        this.readHeader();
      }
      const pixels = this.pixels!;
      const count = Math.min(pixels.length - this.pixelBytes, chunk.length - offset);
      chunk.copy(pixels, this.pixelBytes, offset, offset + count);
      this.pixelBytes += count;
      offset += count;
      if (this.pixelBytes === pixels.length) {
        const frame = {
          width: this.width,
          height: this.height,
          sequence: this.sequence,
          rgba: pixels,
        };
        this.pixels = null;
        this.pixelBytes = 0;
        this.headerBytes = 0;
        this.onFrame(frame);
      }
    }
  }

  private readHeader(): void {
    const width = this.header.readUInt16LE(4);
    const height = this.header.readUInt16LE(6);
    const stride = this.header.readUInt32LE(8);
    const size = this.header.readUInt32LE(12);
    if (
      this.header.toString("ascii", 0, 4) !== MAGIC ||
      width < 320 ||
      width > PORTAL_FRAME_MAX_WIDTH ||
      height < 200 ||
      height > PORTAL_FRAME_MAX_HEIGHT ||
      stride !== width * 4 ||
      size !== stride * height ||
      size > PORTAL_FRAME_MAX_BYTES
    ) {
      this.failed = true;
      throw new Error("PORTAL_FRAME_INVALID");
    }
    this.width = width;
    this.height = height;
    this.sequence = this.header.readUInt32LE(16);
    this.pixels = Buffer.allocUnsafe(size);
  }
}

/** At most one renderer IPC is outstanding and one newer frame is retained. */
export class PortalFrameMailbox {
  private awaitingSequence: number | null = null;
  private latest: PortalFrame | null = null;
  private closed = false;

  constructor(
    private readonly sessionId: string,
    private readonly send: (sessionId: string, frame: PortalFrame) => void,
    /** Pause the child stdout while a renderer frame is outstanding. */
    private readonly setProducerPaused: (paused: boolean) => void,
  ) {}

  offer(frame: PortalFrame): void {
    if (this.closed) return;
    if (this.awaitingSequence !== null) {
      this.latest = frame;
      return;
    }
    this.awaitingSequence = frame.sequence;
    try {
      this.setProducerPaused(true);
      this.send(this.sessionId, frame);
    } catch {
      this.close();
      throw new Error("PORTAL_FRAME_DELIVERY_FAILED");
    }
  }

  ack(sessionId: string, sequence: number): boolean {
    if (this.closed || sessionId !== this.sessionId || sequence !== this.awaitingSequence)
      return false;
    this.awaitingSequence = null;
    const next = this.latest;
    this.latest = null;
    if (next) this.offer(next);
    else this.setProducerPaused(false);
    return true;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.awaitingSequence = null;
    this.latest = null;
    this.setProducerPaused(true);
  }
}
