import type { DaemonTransport, DaemonTransportFactory } from "@getpaseo/client";

export type { DaemonTransport, DaemonTransportFactory };
export const TRANSPORT_CHANNEL = "lyre.studio.transport" as const;
// Match the existing encrypted/admitted foundation channel bounds, including attachments.
export const MAX_FRAME_BYTES = 32 * 1024 * 1024;
export const MAX_PENDING_BYTES = 128 * 1024 * 1024;
export const MAX_PENDING_FRAMES = 200;
export const ACK_TIMEOUT_MS = 30_000;
export interface StudioTransportIdentity {
  sessionId: string;
  channelId: string;
  generation: number;
}
export type WireData = { encoding: "text"; value: string } | { encoding: "bytes"; value: number[] };
export interface WireEnvelope extends StudioTransportIdentity {
  channel: typeof TRANSPORT_CHANNEL;
  version: 1;
  socketId: number;
}
export type StudioTransportMessage = WireEnvelope &
  (
    | { kind: "open" }
    | { kind: "opened" }
    | { kind: "send" | "message"; sequence: number; data: WireData; isBinary: boolean }
    | { kind: "ack"; sequence: number }
    | { kind: "close"; code?: number }
    | { kind: "closed"; code: number; reason: string }
    | { kind: "error"; code: string }
  );
export type PostStudioMessage = (
  message: StudioTransportMessage,
) => void | boolean | PromiseLike<void | boolean>;
export const bridgeError = (code: string): Error & { code: string } =>
  Object.assign(new Error(code), { code });

export function envelope(identity: StudioTransportIdentity, socketId: number): WireEnvelope {
  return { ...identity, socketId, channel: TRANSPORT_CHANNEL, version: 1 };
}
export function matches(
  value: unknown,
  identity: StudioTransportIdentity,
): value is Record<string, unknown> & WireEnvelope {
  if (!value || typeof value !== "object") return false;
  const m = value as Record<string, unknown>;
  return (
    m.channel === TRANSPORT_CHANNEL &&
    m.version === 1 &&
    m.sessionId === identity.sessionId &&
    m.channelId === identity.channelId &&
    m.generation === identity.generation &&
    Number.isSafeInteger(m.socketId) &&
    (m.socketId as number) > 0
  );
}
export function encodeData(data: string | Uint8Array | ArrayBuffer): WireData {
  if (typeof data === "string") {
    if (new TextEncoder().encode(data).byteLength > MAX_FRAME_BYTES)
      throw bridgeError("AMBLE_STUDIO_FRAME_LIMIT");
    return { encoding: "text", value: data };
  }
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.byteLength > MAX_FRAME_BYTES) throw bridgeError("AMBLE_STUDIO_FRAME_LIMIT");
  return { encoding: "bytes", value: Array.from(bytes) };
}
export function decodeData(value: unknown): string | Uint8Array {
  if (!value || typeof value !== "object") throw bridgeError("AMBLE_STUDIO_INVALID_FRAME");
  const data = value as Record<string, unknown>;
  if (data.encoding === "text" && typeof data.value === "string") {
    if (new TextEncoder().encode(data.value).byteLength <= MAX_FRAME_BYTES) return data.value;
  } else if (
    data.encoding === "bytes" &&
    Array.isArray(data.value) &&
    data.value.length <= MAX_FRAME_BYTES &&
    data.value.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)
  )
    return Uint8Array.from(data.value);
  throw bridgeError("AMBLE_STUDIO_INVALID_FRAME");
}
export function dataSize(data: WireData): number {
  // JSON number arrays have up to four characters per byte, plus separators/metadata.
  return data.encoding === "text"
    ? new TextEncoder().encode(data.value).byteLength
    : data.value.length * 4;
}
export function validCloseCode(code: unknown): code is number | undefined {
  return (
    code === undefined ||
    code === 1000 ||
    (Number.isInteger(code) && (code as number) >= 3000 && (code as number) <= 4999)
  );
}

/** Acknowledgement bounds retained postMessage traffic, including a stalled webview. */
export class PendingFrames {
  private frames = new Map<number, { size: number; timer: ReturnType<typeof setTimeout> }>();
  private bytes = 0;
  constructor(private readonly fail: () => void) {}
  add(sequence: number, size: number): void {
    if (this.frames.size >= MAX_PENDING_FRAMES || this.bytes + size > MAX_PENDING_BYTES)
      throw bridgeError("AMBLE_STUDIO_BACKPRESSURE");
    this.bytes += size;
    this.frames.set(sequence, { size, timer: setTimeout(this.fail, ACK_TIMEOUT_MS) });
  }
  ack(sequence: unknown): boolean {
    if (!Number.isSafeInteger(sequence)) return false;
    const frame = this.frames.get(sequence as number);
    if (!frame) return false;
    this.bytes -= frame.size;
    clearTimeout(frame.timer);
    this.frames.delete(sequence as number);
    return true;
  }
  dispose(): void {
    for (const frame of this.frames.values()) clearTimeout(frame.timer);
    this.frames.clear();
    this.bytes = 0;
  }
}
